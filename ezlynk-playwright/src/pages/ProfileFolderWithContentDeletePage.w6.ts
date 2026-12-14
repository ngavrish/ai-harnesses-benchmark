import { type Locator } from '@playwright/test';
import { PROFILE_FOLDER_WITH_CONTENT_DELETE as data } from '../testdata/profileFolderWithContentDelete.w6.js';
import { ProfileFolderMoveWithContentPage } from './ProfileFolderMoveWithContentPage.w6.js';

type FolderWithContentDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderWithContentDeleteFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: удаление папки с вложенной папкой и профилем (кейс AA-900559-001) только
 * через UI. Свои строки ищутся прокруткой таблицы с догрузкой порций, id папок читаются из test-id строк,
 * id копии профиля — из ответа стенда на "Create" окна Copy; Cleanup удаляет по id только данные этого прогона.
 */
export class ProfileFolderWithContentDeletePage extends ProfileFolderMoveWithContentPage {
  /** Id папки "AA-900559" текущего прогона (0 — папка ещё не создана или уже удалена сценарием). */
  contentFolderId = 0;
  /** Id вложенной папки "AA-900559 nested". */
  contentNestedFolderId = 0;
  /** Id профиля "AA-900559 profile". */
  contentProfileId = 0;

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
   * Создаёт папку в текущей папке через "+ New" → "Create folder" и читает её id из test-id строки.
   * @param name Имя папки (с меткой прогона).
   * @returns Id созданной папки.
   */
  async createContentFolder(name: string): Promise<number> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const row = await this.scrollToFolderRow(name);
    return this.readFolderId(row.first());
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папка "AA-900559" с вложенной папкой
   * "AA-900559 nested" и профилем "AA-900559 profile"; стартовая страница — корень Cal ID с видимой строкой
   * "AA-900559". Имена содержат метку прогона, поэтому папки кейса с таким именем на стенде ещё нет.
   */
  async prepareFolderWithContentForDelete(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.waitForPageLoaded();
    this.contentFolderId = await this.createContentFolder(data.folderName);
    await this.openFolderByName(data.folderName);
    // Вложенная папка удаляется вместе с родительской, поэтому в Cleanup её id не нужен.
    this.contentNestedFolderId = await this.createContentFolder(data.nestedFolderName);

    // "+ New" → "Create ECU Profile" в PUBLIC-папке создаёт черновик в DRAFT-корне,
    // поэтому профиль в папке — копия общего профиля, опубликованная в папку.
    this.contentProfileId = await this.createProfileCopy(data.profileName);
    await this.publishToFolder(this.contentProfileId, [data.folderName], this.contentFolderId);

    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.folderName);
  }

  /**
   * Выполняет Cleanup: закрывает окно-предупреждение кнопкой "Cancel", если оно осталось открытым.
   */
  async closeWarningModalIfOpen(): Promise<void> {
    if (this.page.isClosed() || !(await this.warningModal.count())) return;
    await this.click(this.getWarningButton(data.cancelButtonText));
    await this.waitFor(this.warningModal, 'detached');
  }

  /**
   * Выполняет Cleanup: если сценарий не удалил папку "AA-900559" этого прогона, удаляет её по id вместе
   * с содержимым, затем неопубликованную копию профиля этого прогона.
   */
  async deleteRunContentData(): Promise<void> {
    if (this.page.isClosed()) return;
    if (this.contentFolderId) await this.deleteOwnFolderById(this.contentFolderId);
    this.contentFolderId = 0;
    await this.deleteCaseData();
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
    const folderId = page.contentFolderId;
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

    // Шаг 3: кнопка "Delete" в окне-предупреждении; запрос удаления отправляет само приложение.
    const deleted = page.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await page.click(deleteButton);
    const response = await deleted();
    await page.checkEqual(response.ok(), true, 'запрос удаления успешен', expected.closed);
    page.contentFolderId = 0;
    await page.checkElementCount(page.warningModal, 0, expected.closed);
    await page.checkElementCount(page.errorNotifications, 0, expected.closed);

    await page.checkElementCount(page.getFolderRowById(folderId), 0, expected.deleted);
    await page.checkElementCount(folderRow, 0, expected.deleted);
    // Корень открывается заново: строки папки нет и после догрузки всех порций таблицы.
    await page.openCalIdRoot();
    const reloadedRow = page.getFolderRowById(folderId);
    await page.scrollToListRow(reloadedRow);
    await page.checkElementCount(reloadedRow, 0, expected.deleted);
    await page.openRoute(data.routes.buildFolder(page.contentNestedFolderId));
    await page.checkUrl(page.page, data.routes.notFound, {}, expected.deleted);
    await page.openRoute(data.routes.buildProfileInfo(page.contentProfileId));
    await page.checkUrl(page.page, data.routes.notFound, {}, expectedResult);
  }
}
