import { test, type Locator } from '@playwright/test';
import { PROFILE_NESTED_FOLDER_DELETE as data } from '../testdata/profileNestedFolderDelete.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderDeleteWarningPage } from './ProfileFolderDeleteWarningPage.js';

type NestedFolderDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileNestedFolderDeleteFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Страница папки "AA-900560 parent": удаление вложенной папки через 3dot → "Delete" (кейс AA-900560-001). */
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
   * Создаёт папку в текущей папке через "+ New" → "Create folder" (подготовка).
   * @param name Имя папки.
   * @param folderId Id текущей подпапки; без него — корень Cal ID.
   * @returns Id созданной папки.
   */
  async createFolderIn(name: string, folderId?: number): Promise<number> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    const { folders = [] }: FolderListBody = await this.submitFolder(folderId);
    await this.waitFor(this.modal, 'detached');
    const created = folders.find((folder) => folder.name === name);
    if (!created) throw new Error(`Созданной папки ${name} нет в списке`);
    return created.id;
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папка "AA-900560 parent" с папками
   * "AA-900560" и "AA-900560 sibling"; стартовая страница — папка parent на вкладке PUBLIC.
   */
  async prepareParentWithChildren(): Promise<void> {
    await this.logIn();
    await this.deleteRunParentFolders();
    this.parentFolderId = await this.createFolderIn(data.parentFolderName);
    await this.scrollToFolderRow(data.parentFolderName);
    await this.openSubfolder(data.parentFolderName, this.parentFolderId);
    this.deletedFolderId = await this.createFolderIn(data.folderName, this.parentFolderId);
    await this.createFolderIn(data.siblingFolderName, this.parentFolderId);
    await this.waitFor(this.getFolderRow(data.folderName));
    await this.waitFor(this.getFolderRow(data.siblingFolderName));
  }

  /**
   * Выполняет Cleanup: удаляет из корня Cal ID свои папки "AA-900560 parent" (вместе с содержимым).
   */
  async deleteRunParentFolders(): Promise<void> {
    const { folders = [] } = await this.openCalIdRoot();
    const own = folders.filter(
      (folder) =>
        folder.parentId === null &&
        folder.name.startsWith(data.parentPrefix) &&
        isRunName(folder.name),
    );
    for (const folder of own) {
      await this.scrollToFolderRow(folder.name);
      await this.deleteFolder(folder.name);
    }
  }

  /**
   * Повторно открывает папку parent и возвращает свежий список её папок.
   * @returns Папки parent из ответа API.
   */
  async openParentFolderList(): Promise<FolderListBody> {
    const listed = this.waitForFolderList(this.parentFolderId);
    await this.openRoute(data.routes.buildFolder(this.parentFolderId));
    const response = await test.step(`Дождаться списка папки [id=${this.parentFolderId}]`, () =>
      listed);
    await this.waitFor(this.newButton);
    return (await response.json()) as FolderListBody;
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

    // Шаг 3: кнопка "Delete" в окне-предупреждении.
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
    const { folders = [] }: FolderListBody = await page.openParentFolderList();
    await page.checkEqual(
      folders.some((folder) => folder.id === page.deletedFolderId),
      false,
      'папка AA-900560 в свежем списке папки parent',
      expected.deleted,
    );
    await page.checkEqual(
      folders.some((folder) => folder.name === data.siblingFolderName),
      true,
      'папка AA-900560 sibling в свежем списке папки parent',
      expected.deleted,
    );
    await page.checkElementCount(folderRow, 0, expected.deleted);
    await page.checkVisibility(siblingRow, expectedResult);
  }
}
