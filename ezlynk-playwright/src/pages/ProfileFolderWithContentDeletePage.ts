import { type Locator } from '@playwright/test';
import { PROFILE_FOLDER_WITH_CONTENT_DELETE as data } from '../testdata/profileFolderWithContentDelete.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderMoveWithContentPage } from './ProfileFolderMoveWithContentPage.js';

type FolderWithContentDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderWithContentDeleteFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Корень Cal ID на вкладке PUBLIC: удаление папки с вложенной папкой и профилем (кейс AA-900559-001). */
export class ProfileFolderWithContentDeletePage extends ProfileFolderMoveWithContentPage {
  /** Id папки "AA-900559" текущего прогона. */
  contentFolderId = 0;
  /** Id вложенной папки "AA-900559 nested". */
  contentNestedFolderId = 0;
  /** Id профиля "AA-900559 profile". */
  contentProfileId = 0;
  /** Id draft-копии, ещё не опубликованной в папку (для Cleanup). */
  private unpublishedDraftId: number | null = null;

  /**
   * Находит окно-предупреждение об удалении.
   * @returns Локатор окна "DELETE 1 item".
   */
  get warningModal(): Locator {
    return this.modal.filter({
      has: this.page.locator('app-modal-title').filter({ hasText: data.warningTitle }),
    });
  }

  /**
   * Находит тело окна-предупреждения.
   * @returns Локатор тела окна.
   */
  get warningBody(): Locator {
    return this.warningModal.locator('app-modal-body');
  }

  /**
   * Находит всплывающие уведомления об ошибке.
   * @returns Локатор уведомлений с текстом ошибки.
   */
  get errorNotifications(): Locator {
    return this.page
      .locator('app-notification-info')
      .filter({ hasText: data.errorNotificationText });
  }

  /**
   * Находит кнопку подвала окна-предупреждения по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWarningButton(text: string): Locator {
    return this.warningModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папка "AA-900559" с вложенной папкой
   * "AA-900559 nested" и профилем "AA-900559 profile"; стартовая страница — корень Cal ID.
   */
  async prepareFolderWithContentForDelete(): Promise<void> {
    await this.logIn();
    await this.deleteRunContentFolders();
    await this.createRootFolder(data.folderName);
    await this.scrollToFolderRow(data.folderName);
    this.contentFolderId = await this.openFolderByName(data.folderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.nestedFolderName);
    const { folders = [] }: FolderListBody = await this.submitFolder(this.contentFolderId);
    await this.waitFor(this.modal, 'detached');
    const nested = folders.find((folder) => folder.name === data.nestedFolderName);
    if (!nested) throw new Error(`В папке ${data.folderName} нет ${data.nestedFolderName}`);
    this.contentNestedFolderId = nested.id;

    // "+ New" → "Create ECU Profile" в PUBLIC-папке создаёт черновик в DRAFT-корне,
    // поэтому профиль в папке — копия общего профиля, опубликованная в папку.
    this.unpublishedDraftId = await this.createProfileCopy(data.profileName);
    this.contentProfileId = this.unpublishedDraftId;
    await this.publishToFolder(this.unpublishedDraftId, [data.folderName], this.contentFolderId);
    this.unpublishedDraftId = null;

    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.folderName);
  }

  /**
   * Удаляет из корня Cal ID папки кейса текущего прогона (вместе с содержимым) через 3dot → "Delete".
   */
  async deleteRunContentFolders(): Promise<void> {
    const { folders = [] }: FolderListBody = await this.openCalIdRoot();
    const own = folders.filter(
      (folder) =>
        folder.parentId === null &&
        folder.name.startsWith(data.folderPrefix) &&
        isRunName(folder.name),
    );
    for (const folder of own) {
      await this.scrollToFolderRow(folder.name);
      await this.deleteFolder(folder.name);
    }
  }

  /**
   * Выполняет Cleanup: закрывает окно-предупреждение кнопкой "Cancel", если оно осталось открытым.
   */
  async closeWarningModalIfOpen(): Promise<void> {
    if (!(await this.warningModal.count())) return;
    await this.click(this.getWarningButton(data.cancelButtonText));
    await this.waitFor(this.warningModal, 'detached');
  }

  /**
   * Выполняет Cleanup: удаляет свои папки и неопубликованную копию профиля, если сценарий не дошёл до удаления.
   */
  async deleteRunContentData(): Promise<void> {
    await this.deleteRunContentFolders();
    if (this.unpublishedDraftId !== null) await this.deleteDraftProfile(this.unpublishedDraftId);
    this.unpublishedDraftId = null;
  }

  /**
   * Сценарий AA-900559-001: 3dot у "AA-900559" → "Delete" → предупреждение → "Delete".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderWithContentDelete({
    folderPage: page,
    expectedResult,
  }: FolderWithContentDeleteFixtures): Promise<void> {
    const { expected } = data;
    const folderRow = page.getFolderRow(data.folderName);

    // Шаг 1: кнопка 3dot в строке папки "AA-900559".
    await page.hover(folderRow);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), expected.menu);

    // Шаг 2: опция "Delete".
    await page.click(page.getMenuItem(data.deleteOption));
    const deleteButton = page.getWarningButton(data.deleteButtonText);
    await page.checkTextContains(page.warningBody, data.warningConfirmText, expected.warning);
    await page.checkVisibility(deleteButton, expected.warning);
    await page.checkClass(deleteButton, /^(?!.*\bdisabled\b)/, expected.warning);

    // Шаг 3: кнопка "Delete" в окне-предупреждении.
    const deleted = page.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await page.click(deleteButton);
    const response = await deleted();
    await page.checkEqual(response.ok(), true, 'запрос удаления успешен', expected.closed);
    await page.checkElementCount(page.warningModal, 0, expected.closed);
    await page.checkElementCount(page.errorNotifications, 0, expected.closed);

    await page.checkElementCount(folderRow, 0, expected.deleted);
    const { folders = [] }: FolderListBody = await page.openCalIdRoot();
    await page.checkEqual(
      folders.some((folder) => folder.id === page.contentFolderId),
      false,
      'папка AA-900559 в списке корня Cal ID',
      expected.deleted,
    );
    await page.openRoute(data.routes.buildFolder(page.contentNestedFolderId));
    await page.checkUrl(page.page, data.routes.notFound, {}, expected.deleted);
    await page.openRoute(data.routes.buildProfileInfo(page.contentProfileId));
    await page.checkUrl(page.page, data.routes.notFound, {}, expectedResult);
  }
}
