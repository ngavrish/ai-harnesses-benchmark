import type { Locator } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_MODAL as data } from '../testdata/profileFolderMoveModal.w6.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.w6.js';

type FolderMoveModalFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveModalFixtures.w6.js').test>[2]
>[0];

/**
 * Корень Cal ID на вкладке PUBLIC: меню 3dot папки и окно "MOVE 1 ITEM TO" (кейс AA-900546-001) только через UI.
 * Свои папки ищутся прокруткой таблицы с догрузкой порций, их id читаются из test-id строк, Cleanup удаляет
 * по id только папки, созданные этим прогоном.
 */
export class ProfileFolderMoveModalPage extends ProfileFolderCreationPage {
  /** Id папок корня Cal ID, созданных этим прогоном. */
  protected readonly ownFolderIds: number[] = [];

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
   * Создаёт папку в корне Cal ID через "+ New" → "Create folder" и запоминает её id из test-id строки.
   * @param name Имя папки (с меткой прогона).
   */
  async createRootFolder(name: string): Promise<void> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const row = await this.waitForFolderRow(name);
    this.ownFolderIds.push(await this.readFolderId(row.first()));
  }

  /**
   * Выполняет Preconditions: вход техником A, папки "AA-900546 source" и "AA-900546 target" этого прогона
   * в корне Cal ID; корень открывается заново, строка "AA-900546 source" находится прокруткой таблицы.
   * Имена папок содержат метку прогона, поэтому папок кейса с такими именами на стенде ещё нет.
   */
  async prepareMoveFolders(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.sourceFolderName);
    await this.createRootFolder(data.targetFolderName);
    await this.openCalIdRoot();
    const row = await this.waitForFolderRow(data.sourceFolderName);
    await row.scrollIntoViewIfNeeded();
  }

  /**
   * Выполняет Cleanup: закрывает окно "MOVE 1 ITEM TO" кнопкой "Cancel" без перемещения.
   */
  async closeMoveModalIfOpen(): Promise<void> {
    if (this.page.isClosed() || !(await this.moveModal.count())) return;
    await this.click(this.cancelButton);
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Выполняет Cleanup: удаляет по id через 3dot → "Delete" папки, созданные этим прогоном.
   */
  async deleteOwnFolders(): Promise<void> {
    if (this.page.isClosed()) return;
    for (const id of [...this.ownFolderIds]) {
      await this.deleteOwnFolderById(id);
      this.ownFolderIds.splice(this.ownFolderIds.indexOf(id), 1);
    }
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

    // Шаг 2: опция "Move"; дерево папок окно запрашивает само.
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
