import { PROFILE_FOLDER_RENAME as renameData } from '../testdata/profileFolderRename.js';
import { PROFILE_FOLDER_RENAME_OTHER_PARENT as data } from '../testdata/profileFolderRenameOtherParent.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderRenamePage } from './ProfileFolderRenamePage.js';

type FolderRenameOtherParentFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderRenameOtherParentFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: "Rename" папки в имя папки из другой папки (кейс AA-900555-001). */
export class ProfileFolderRenameOtherParentPage extends ProfileFolderRenamePage {
  /**
   * Удаляет из корня Cal ID папки кейса текущего прогона (вложенные — вместе с родителем) через 3dot → "Delete".
   */
  async deleteOtherParentFolders(): Promise<void> {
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
   * Выполняет Preconditions: вход техником A; в корне Cal ID папки "AA-900555 old" и "AA-900555 other parent",
   * в "other parent" — папка "AA-900555 same"; стартовая страница — корень Cal ID.
   */
  async prepareOtherParentFolders(): Promise<void> {
    await this.logIn();
    await this.deleteOtherParentFolders();
    await this.createRootFolder(data.oldFolderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.otherParentFolderName);
    const { folders = [] } = await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const parent = folders.find(
      (folder) => folder.parentId === null && folder.name === data.otherParentFolderName,
    );
    if (!parent) throw new Error(`Папка ${data.otherParentFolderName} не найдена после создания`);
    await this.scrollToFolderRow(data.otherParentFolderName);
    await this.openSubfolder(data.otherParentFolderName, parent.id);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.sameFolderName);
    await this.submitFolder(parent.id);
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(data.sameFolderName));
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.oldFolderName);
  }

  /**
   * Сценарий AA-900555-001: 3dot у "AA-900555 old" → "Rename" → "AA-900555 same" → "Save".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderRenameOtherParent({
    folderPage: page,
    expectedResult,
  }: FolderRenameOtherParentFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot в строке папки "AA-900555 old".
    await page.hover(page.getFolderRow(data.oldFolderName));
    await page.click(page.getFolderMenuButton(data.oldFolderName));
    await page.checkVisibility(page.getMenuItem(renameData.renameOption), data.expected.menu);

    // Шаг 2: опция "Rename".
    await page.click(page.getMenuItem(renameData.renameOption));
    await page.checkText(page.renameModalTitle, renameData.renameModalTitle, data.expected.modal);
    await page.checkVisibility(page.renameInput, data.expected.modal);

    // Шаг 3: имя папки из "AA-900555 other parent".
    await page.fill(page.renameInput, data.sameFolderName);
    await page.checkValue(page.renameInput, data.sameFolderName, data.expected.input);

    // Шаг 4: "Save".
    const renamed = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        renameData.api.rename.test(new URL(response.url()).pathname),
    );
    await page.click(page.getRenameButton(renameData.saveButtonText));
    const response = await renamed;
    await page.checkEqual(response.ok(), true, data.expected.renamed);
    await page.checkElementCount(page.renameModal, 0, data.expected.renamed);
    await page.checkElementCount(page.getFolderRow(data.oldFolderName), 0, data.expected.renamed);
    await page.checkElementCount(page.getFolderRow(data.sameFolderName), 1, data.expected.renamed);
    await page.checkVisibility(page.getFolderRow(data.sameFolderName), expectedResult);
  }
}
