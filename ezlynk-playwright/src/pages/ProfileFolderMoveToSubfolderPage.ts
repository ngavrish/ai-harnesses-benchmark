import { PROFILE_FOLDER_MOVE_TO_SUBFOLDER as data } from '../testdata/profileFolderMoveToSubfolder.js';
import { ProfileFolderMoveToRootPage } from './ProfileFolderMoveToRootPage.js';

type FolderMoveToSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveToSubfolderFixtures.js').test>[2]
>[0];

/** Перемещение папки из одной некорневой папки в другую через окно "MOVE 1 ITEM TO" (кейс AA-900548-001). */
export class ProfileFolderMoveToSubfolderPage extends ProfileFolderMoveToRootPage {
  /** Папка source создана тестом (для Cleanup). */
  private sourceCreated = false;
  /** Папка target создана тестом (для Cleanup). */
  private targetCreated = false;

  /**
   * Выполняет Preconditions: вход техником A, папки source и target в корне Cal ID, в source — папка moved;
   * стартовая страница — корень Cal ID с видимой строкой source.
   */
  async prepareMoveFolders(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.sourceFolderName);
    this.sourceCreated = true;
    await this.createRootFolder(data.targetFolderName);
    this.targetCreated = true;
    await this.scrollToFolderRow(data.sourceFolderName);
    const sourceId = await this.openFolderByName(data.sourceFolderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.movedFolderName);
    await this.submitFolder(sourceId);
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(data.movedFolderName));
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.sourceFolderName);
  }

  /**
   * Выполняет Cleanup: удаляет из корня Cal ID свои папки target (вместе с moved) и source.
   */
  async deleteCaseFolders(): Promise<void> {
    const names = [
      ...(this.targetCreated ? [data.targetFolderName] : []),
      ...(this.sourceCreated ? [data.sourceFolderName] : []),
    ];
    for (const name of names) {
      await this.openCalIdRoot();
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Сценарий AA-900548-001: папка "AA-900548 moved" переносится из "AA-900548 source" в "AA-900548 target".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderMoveToSubfolder({
    folderPage: page,
    expectedResult,
  }: FolderMoveToSubfolderFixtures): Promise<void> {
    const { expected } = data;
    const movedRow = page.getFolderRow(data.movedFolderName);
    const targetItem = page.getTreeItem(data.targetFolderName);

    // Шаг 1: открыть папку "AA-900548 source".
    await page.openFolderByName(data.sourceFolderName);
    await page.checkUrl(page.page, data.folderUrl, {}, expected.sourceTable);
    await page.checkText(page.currentFolderCrumb, data.sourceFolderName, expected.sourceTable);
    await page.checkVisibility(movedRow, expected.sourceTable);

    // Шаг 2: 3dot в строке "AA-900548 moved".
    await page.hover(movedRow);
    await page.click(page.getFolderMenuButton(data.movedFolderName));
    await page.checkVisibility(page.getMenuItem(data.moveOption), expected.menu);

    // Шаг 3: опция "Move".
    await page.click(page.getMenuItem(data.moveOption));
    await page.checkText(page.moveModalTitle, data.moveModalTitle, expected.modal);
    await page.checkVisibility([page.rootTreeItem, targetItem], expected.modal);

    // Шаг 4: папка "AA-900548 target" в окне.
    await page.click(targetItem.locator('.item-name').first());
    await page.checkClass(targetItem, /\bselected\b/, expected.targetSelected);
    await page.checkVisibility(page.getTreeTick(targetItem), expected.targetSelected);

    // Шаг 5: кнопка "Move" окна.
    await page.submitMove();
    await page.checkElementCount(page.moveModal, 0, expected.closed);
    await page.checkElementCount(movedRow, 0, expected.goneFromSource);

    // Шаг 6: открыть папку "AA-900548 target" (через корень Cal ID со свежим списком папок).
    await page.openCalIdRoot();
    await page.scrollToFolderRow(data.targetFolderName);
    await page.openFolderByName(data.targetFolderName);
    await page.checkText(page.currentFolderCrumb, data.targetFolderName, expected.inTarget);
    await page.checkVisibility(movedRow, expectedResult);
  }
}
