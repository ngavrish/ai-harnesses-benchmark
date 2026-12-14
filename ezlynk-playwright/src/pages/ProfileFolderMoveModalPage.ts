import { test, type Locator } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_MODAL as data } from '../testdata/profileFolderMoveModal.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type FolderMoveModalFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveModalFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: меню 3dot папки и окно "MOVE 1 ITEM TO" (кейс AA-900546-001). */
export class ProfileFolderMoveModalPage extends ProfileFolderCreationPage {
  /**
   * Находит кнопку 3dot в строке папки.
   * @param name Имя папки.
   * @returns Локатор кнопки 3dot.
   */
  getFolderMenuButton(name: string): Locator {
    return this.getFolderRow(name).locator('app-ecu-profile-folder-context-menu .dropdown-icon');
  }

  /**
   * Находит окно перемещения с деревом папок.
   * @returns Локатор окна "MOVE 1 ITEM TO".
   */
  get moveModal(): Locator {
    return this.modal.filter({ has: this.page.locator('app-tree') });
  }

  /**
   * Находит заголовок окна перемещения.
   * @returns Локатор заголовка.
   */
  get moveModalTitle(): Locator {
    return this.moveModal.locator('app-modal-title');
  }

  /**
   * Находит корневой узел дерева — папку Cal ID кейса.
   * @returns Локатор корневого узла.
   */
  get rootTreeItem(): Locator {
    return this.moveModal
      .locator('app-tree-item .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит узлы дерева окна (кроме корня) по имени папки.
   * @param name Имя папки.
   * @returns Локатор узлов с таким именем.
   */
  getTreeItem(name: string): Locator {
    return this.moveModal
      .locator('app-tree-item .item:not(.root)')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит кнопку "Cancel" окна перемещения.
   * @returns Локатор кнопки "Cancel".
   */
  get cancelButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.cancelButtonText });
  }

  /**
   * Прокручивает таблицу корня колесом мыши, пока строка папки не отрисуется (список догружается порциями).
   * @param name Имя папки.
   */
  async scrollToFolderRow(name: string): Promise<void> {
    const row = this.getFolderRow(name);
    await test.step(`Прокрутить таблицу до строки папки [имя=${name}]`, () =>
      expect(async () => {
        if (!(await row.count())) {
          await this.page.locator('app-table-body').hover({ position: { x: 10, y: 10 } });
          await this.page.mouse.wheel(0, data.wheelStepPx);
        }
        await expect(row).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: data.revealTimeoutMs }));
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Создаёт папку в корне Cal ID через "+ New" → "Create folder" (подготовка).
   * @param name Имя папки.
   */
  async createRootFolder(name: string): Promise<void> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Удаляет из корня Cal ID папки кейса текущего прогона через 3dot → "Delete".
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
   * Выполняет Preconditions: вход техником A, папки "AA-900546 source" и "AA-900546 target" в корне Cal ID.
   */
  async prepareMoveFolders(): Promise<void> {
    await this.logIn();
    await this.deleteRunFolders();
    await this.createRootFolder(data.sourceFolderName);
    await this.createRootFolder(data.targetFolderName);
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.sourceFolderName);
  }

  /**
   * Выполняет Cleanup: закрывает окно "MOVE 1 ITEM TO" кнопкой "Cancel" без перемещения.
   */
  async closeMoveModalIfOpen(): Promise<void> {
    if (!(await this.moveModal.count())) return;
    await this.click(this.cancelButton);
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Сценарий AA-900546-001: 3dot у папки "AA-900546 source" → "Move" → окно со списком папок назначения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderMoveModal({
    folderPage: page,
    expectedResult,
  }: FolderMoveModalFixtures): Promise<void> {
    // Шаг 1: кнопка 3dot в строке папки "AA-900546 source".
    await page.hover(page.getFolderRow(data.sourceFolderName));
    await page.click(page.getFolderMenuButton(data.sourceFolderName));
    await page.checkVisibility(page.getMenuItem(data.moveOption), data.expected.menu);

    // Шаг 2: опция "Move".
    const hierarchyLoaded = page.waitForResponse(
      page.page,
      (response) =>
        new URL(response.url()).pathname === data.api.hierarchy &&
        response.request().method() === 'GET' &&
        response.ok(),
    );
    await page.click(page.getMenuItem(data.moveOption));
    await page.checkText(page.moveModalTitle, data.moveModalTitle, data.expected.modal);
    await hierarchyLoaded;

    await page.checkVisibility(
      [page.rootTreeItem, page.getTreeItem(data.targetFolderName)],
      data.expected.targets,
    );
    await page.checkElementCount(page.getTreeItem(data.sourceFolderName), 0, data.expected.targets);
    await page.checkElementCount(page.getTreeItem(data.targetFolderName), 1, expectedResult);
  }
}
