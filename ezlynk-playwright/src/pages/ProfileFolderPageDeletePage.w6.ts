import { test, type Locator, type Response } from '@playwright/test';
import { PROFILE_FOLDER_PAGE_DELETE as data } from '../testdata/profileFolderPageDelete.w6.js';
import { ProfileFolderDeleteWarningPage } from './ProfileFolderDeleteWarningPage.w6.js';

type FolderPageDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderPageDeleteFixtures.w6.js').test>[2]
>[0];

/**
 * Страница папки "AA-900561": удаление самой папки через 3dot заголовка → "Delete" (кейс AA-900561-001)
 * только через UI. Своя папка ищется в корне Cal ID прокруткой таблицы с догрузкой порций, её id читается
 * из test-id строки при создании; Cleanup удаляет по id только папку этого прогона, если сценарий её не удалил.
 */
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
   * Находит строки профилей (не папок) в таблице текущей папки: папки в корне идут первыми.
   * @returns Локатор строк профилей.
   */
  get profileRows(): Locator {
    return this.tableRows.filter({
      hasNot: this.page.locator('.profile-name-container-wrapper._is-folder'),
    });
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос списка папки, который отправит само приложение.
   * @param folderId Id папки; без него — список корня Cal ID.
   * @returns Ожидание успешного ответа.
   */
  waitForFolderList(folderId?: number): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папка "AA-900561", созданная через
   * "+ New" → "Create folder"; стартовая страница — корень Cal ID на вкладке PUBLIC, строка папки
   * находится прокруткой таблицы. Имя содержит метку прогона, поэтому такой папки на стенде ещё нет.
   */
  async prepareFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.folderName);
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.folderName);
    this.folderId = await this.readFolderId(row.first());
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Повторно открывает корень Cal ID и догружает порции, пока не появится строка папки или первая
   * строка профиля (папки в корне идут перед профилями, значит дальше папки уже не будет).
   */
  async openRootThroughFolders(): Promise<void> {
    await this.openCalIdRoot();
    await this.scrollToListRow(this.getFolderRowById(this.folderId).or(this.profileRows));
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

    // Шаг 4: кнопка "Delete" в окне-предупреждении; запрос удаления отправляет само приложение.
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
    page.removeOwnFolderId(page.folderId);
    await page.checkElementCount(page.warningModal, 0, expected.closed);

    await test.step(`Дождаться списка корня [CalId=${data.calId}]`, () => rootListed);
    await page.checkUrl(page.page, data.routes.rootUrl, {}, expected.deleted);
    await page.checkText(page.lastBreadcrumb, data.calId, expected.deleted);
    await page.checkElementCount(folderRow, 0, expected.deleted);

    // Повторное открытие корня Cal ID: таблица строится заново, удалённой папки среди папок нет.
    await page.openRootThroughFolders();
    await page.checkElementCount(page.getFolderRowById(page.folderId), 0, expected.deleted);
    await page.checkElementCount(folderRow, 0, expectedResult);
  }
}
