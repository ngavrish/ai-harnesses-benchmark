import { type Locator } from '@playwright/test';
import { PROFILE_NESTED_FOLDER_DELETE as data } from '../testdata/profileNestedFolderDelete.w6.js';
import { ProfileFolderDeleteWarningPage } from './ProfileFolderDeleteWarningPage.w6.js';

type NestedFolderDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileNestedFolderDeleteFixtures.w6.js').test>[2]
>[0];

/**
 * Страница папки "AA-900560 parent": удаление вложенной папки через 3dot → "Delete" (кейс AA-900560-001)
 * только через UI. Папка parent ищется в корне Cal ID прокруткой таблицы с догрузкой порций, id папок
 * читаются из test-id строк; Cleanup удаляет по id только папку parent этого прогона вместе с содержимым.
 */
export class ProfileNestedFolderDeletePage extends ProfileFolderDeleteWarningPage {
  /** Id папки "AA-900560 parent" текущего прогона. */
  parentFolderId = 0;
  /** Id удаляемой папки "AA-900560". */
  deletedFolderId = 0;

  /**
   * Находит последнюю крошку навигации (текущая папка).
   * @returns Локатор последней крошки.
   */
  get lastBreadcrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Создаёт папку в открытой подпапке через "+ New" → "Create folder" (подготовка).
   * @param name Имя папки (с меткой прогона).
   * @returns Id созданной папки из test-id её строки.
   */
  async createChildFolder(name: string): Promise<number> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const row = await this.waitForFolderRow(name);
    return this.readFolderId(row.first());
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папка "AA-900560 parent" с папками
   * "AA-900560" и "AA-900560 sibling"; стартовая страница — папка parent на вкладке PUBLIC.
   * Имена содержат метку прогона, поэтому папок кейса с такими именами на стенде ещё нет.
   */
  async prepareParentWithChildren(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.parentFolderName);
    await this.openCalIdRoot();
    const parentRow = await this.waitForFolderRow(data.parentFolderName);
    this.parentFolderId = await this.readFolderId(parentRow.first());
    await this.openSubfolder(data.parentFolderName);
    await this.checkUrl(this.page, data.routes.buildFolderUrl(this.parentFolderId));
    this.deletedFolderId = await this.createChildFolder(data.folderName);
    await this.createChildFolder(data.siblingFolderName);
    await this.waitFor(this.getFolderRow(data.folderName));
    await this.waitFor(this.getFolderRow(data.siblingFolderName));
  }

  /**
   * Повторно открывает папку parent по её маршруту и дожидается строки "AA-900560 sibling" на экране.
   */
  async openParentFolderAgain(): Promise<void> {
    await this.openRoute(data.routes.buildFolder(this.parentFolderId));
    await this.waitFor(this.newButton);
    await this.waitFor(this.getFolderRow(data.siblingFolderName));
  }

  /**
   * Сценарий AA-900560-001: 3dot у "AA-900560" в папке parent → "Delete" → предупреждение → "Delete".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNestedFolderDelete({
    folderPage: page,
    expectedResult,
  }: NestedFolderDeleteFixtures): Promise<void> {
    const { expected } = data;
    const folderRow = page.getFolderRow(data.folderName);
    const siblingRow = page.getFolderRow(data.siblingFolderName);

    // Шаг 1: кнопка 3dot в строке папки "AA-900560".
    await page.hover(folderRow);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.deleteOption), expected.menu);

    // Шаг 2: опция "Delete".
    await page.click(page.getMenuItem(data.deleteOption));
    await page.checkTextContains(page.warningBody, data.warningConfirmText, expected.warning);
    await page.checkVisibility(page.getWarningButton(data.deleteButtonText), expected.warning);

    // Шаг 3: кнопка "Delete" в окне-предупреждении; запрос удаления отправляет само приложение.
    const deleted = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await page.click(page.getWarningButton(data.deleteButtonText));
    const response = await deleted;
    await page.checkEqual(response.ok(), true, 'запрос удаления успешен', expected.closed);
    await page.checkElementCount(page.warningModal, 0, expected.closed);
    await page.checkUrl(
      page.page,
      data.routes.buildFolderUrl(page.parentFolderId),
      {},
      expected.closed,
    );
    await page.checkText(page.lastBreadcrumb, data.parentFolderName, expected.closed);

    await page.checkElementCount(folderRow, 0, expected.deleted);
    await page.checkVisibility(siblingRow, expected.deleted);

    // Повторное открытие папки parent: список строится заново, удалённой папки в нём нет.
    await page.openParentFolderAgain();
    await page.checkElementCount(page.getFolderRowById(page.deletedFolderId), 0, expected.deleted);
    await page.checkElementCount(folderRow, 0, expected.deleted);
    await page.checkVisibility(siblingRow, expectedResult);
  }
}
