import { test, type Locator } from '@playwright/test';
import { PROFILE_FOLDER_PAGE_DELETE as data } from '../testdata/profileFolderPageDelete.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderDeleteWarningPage } from './ProfileFolderDeleteWarningPage.js';

type FolderPageDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderPageDeleteFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Страница папки "AA-900561": удаление самой папки через 3dot заголовка → "Delete" (кейс AA-900561-001). */
export class ProfileFolderPageDeletePage extends ProfileFolderDeleteWarningPage {
  /** Id папки "AA-900561" текущего прогона. */
  folderId = 0;

  /**
   * Находит заголовок страницы папки (имя открытой папки).
   * @returns Локатор заголовка.
   */
  get folderTitle(): Locator {
    return this.page.locator('.top-bar__title');
  }

  /**
   * Находит последнюю крошку навигации (текущая папка).
   * @returns Локатор последней крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит кнопку 3dot в заголовке страницы папки.
   * @returns Локатор кнопки меню папки.
   */
  get folderPageMenuButton(): Locator {
    return this.page.locator(
      '.top-bar__context-menu app-ecu-profile-folder-context-menu .dropdown-icon',
    );
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папка "AA-900561", созданная через
   * "+ New" → "Create folder"; стартовая страница — корень Cal ID на вкладке PUBLIC.
   */
  async prepareFolder(): Promise<void> {
    await this.logIn();
    await this.deleteRunFolders();
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.folderName);
    const { folders = [] }: FolderListBody = await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const created = folders.find((folder) => folder.name === data.folderName);
    if (!created) throw new Error(`Созданной папки ${data.folderName} нет в списке корня`);
    this.folderId = created.id;
    await this.scrollToFolderRow(data.folderName);
  }

  /**
   * Выполняет Cleanup: удаляет из корня Cal ID свои папки "AA-900561", если сценарий их не удалил.
   */
  async deleteRunFolders(): Promise<void> {
    const { folders = [] } = await this.openCalIdRoot();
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
   * Сценарий AA-900561-001: открыть "AA-900561" → 3dot страницы папки → "Delete" → предупреждение → "Delete".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderPageDelete({
    folderPage: page,
    expectedResult,
  }: FolderPageDeleteFixtures): Promise<void> {
    const { expected } = data;
    const folderRow = page.getFolderRow(data.folderName);

    // Шаг 1: открыть папку "AA-900561".
    const folderListed = page.waitForFolderList(page.folderId);
    await page.click(folderRow.locator('.profile-name-link'));
    await test.step(`Дождаться списка папки [id=${page.folderId}]`, () => folderListed);
    await page.checkUrl(
      page.page,
      data.routes.buildFolderUrl(page.folderId),
      {},
      expected.folderPage,
    );
    await page.checkText(page.folderTitle, data.folderName, expected.folderPage);
    await page.checkText(page.lastBreadcrumb, data.folderName, expected.folderPage);

    // Шаг 2: кнопка 3dot на странице папки.
    await page.click(page.folderPageMenuButton);
    await page.checkVisibility(page.getMenuItem(data.deleteOption), expected.menu);

    // Шаг 3: опция "Delete".
    await page.click(page.getMenuItem(data.deleteOption));
    await page.checkTextContains(page.warningBody, data.warningConfirmText, expected.warning);
    await page.checkVisibility(page.getWarningButton(data.deleteButtonText), expected.warning);

    // Шаг 4: кнопка "Delete" в окне-предупреждении.
    const deleted = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    const rootListed = page.waitForFolderList();
    await page.click(page.getWarningButton(data.deleteButtonText));
    const response = await deleted;
    await page.checkEqual(response.ok(), true, 'запрос удаления успешен', expected.closed);
    await page.checkElementCount(page.warningModal, 0, expected.closed);

    await test.step(`Дождаться списка корня [CalId=${data.calId}]`, () => rootListed);
    await page.checkUrl(page.page, data.routes.rootUrl, {}, expected.deleted);
    await page.checkText(page.lastBreadcrumb, data.calId, expected.deleted);
    await page.checkElementCount(folderRow, 0, expected.deleted);
    const { folders = [] }: FolderListBody = await page.openCalIdRoot();
    await page.checkEqual(
      folders.some((folder) => folder.id === page.folderId),
      false,
      'папка AA-900561 в свежем списке корня Cal ID',
      expected.deleted,
    );
    await page.checkElementCount(folderRow, 0, expectedResult);
  }
}
