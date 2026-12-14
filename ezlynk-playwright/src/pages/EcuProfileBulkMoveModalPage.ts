import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_BULK_MOVE_MODAL as data } from '../testdata/ecuProfileBulkMoveModal.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type BulkMoveModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileBulkMoveModalFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: выбор строк чекбоксами и окно "MOVE N ITEM(S) TO" (кейс AA-900569-001). */
export class EcuProfileBulkMoveModalPage extends ProfileFolderCreationPage {
  /** Имена папок, созданных тестом в Preconditions (для Cleanup). */
  readonly createdFolders: string[] = [];

  /**
   * Находит все отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит счётчик выбранных элементов панели действий.
   * @returns Локатор панели действий с текстом "N items selected".
   */
  get actionsBar(): Locator {
    return this.page.locator('.actions-bar');
  }

  /**
   * Находит кнопку с иконкой стрелки панели выбранных элементов.
   * @returns Локатор кнопки перемещения.
   */
  get moveActionButton(): Locator {
    return this.actionsBar.locator('.move-action');
  }

  /**
   * Находит модальное окно перемещения с деревом папок.
   * @returns Локатор окна "MOVE N ITEM(S) TO".
   */
  get moveModal(): Locator {
    return this.page
      .locator('.modal-adaptive-content-holder')
      .filter({ has: this.page.locator('app-tree-item') });
  }

  /**
   * Находит заголовок окна перемещения.
   * @returns Локатор заголовка.
   */
  get moveModalTitle(): Locator {
    return this.moveModal.locator('app-modal-title .title');
  }

  /**
   * Находит корневую папку Cal ID в дереве окна перемещения.
   * @returns Локатор корневого узла дерева.
   */
  get treeRoot(): Locator {
    return this.moveModal
      .locator('app-tree-item .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит кнопку "Cancel" в подвале окна перемещения.
   * @returns Локатор кнопки "Cancel".
   */
  get cancelButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.cancelButton });
  }

  /**
   * Находит папки дерева окна перемещения по именам.
   * @param names Имена папок.
   * @returns Локатор узлов дерева с любым из этих имён.
   */
  getTreeFolders(names: string[]): Locator {
    const selector = names.map((name) => `.item-name[title="${name}"]`).join(', ');
    return this.moveModal
      .locator('app-tree-item .item:not(.root)')
      .filter({ has: this.page.locator(selector) });
  }

  /**
   * Находит чекбокс строки папки текущей таблицы.
   * @param name Имя папки.
   * @returns Локатор чекбокса строки.
   */
  getRowCheckbox(name: string): Locator {
    return this.getFolderRow(name).locator('app-check-box');
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит строку папки.
   * @param name Имя папки.
   */
  async scrollToFolderRow(name: string): Promise<void> {
    const row = this.getFolderRow(name);
    // Общая догрузка порций открывает страницу заново, если стенд оборвал запрос порции.
    await this.scrollToListRow(row);
    await test.step(`Прокрутить таблицу до строки папки [папка=${name}]`, async () => {
      await expect(async () => {
        if ((await row.count()) > 0) return;
        const lastRow = this.listRows.last();
        await lastRow.scrollIntoViewIfNeeded();
        const box = await lastRow.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.wheelStepPx);
        await expect(row).toHaveCount(1, { timeout: data.scrollWaitMs });
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Создаёт папку в корне Cal ID через "+ New" → "Create folder".
   * @param name Имя папки с меткой прогона.
   */
  async createRootFolder(name: string): Promise<void> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    this.createdFolders.push(name);
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, три тестовые папки и папка назначения в корне Cal ID
   * на вкладке PUBLIC, строки тестовых папок подгружены в таблицу.
   */
  async prepareBulkMoveModal(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    for (const name of [data.targetFolderName, ...data.itemNames])
      await this.createRootFolder(name);
    for (const name of data.itemNames) await this.scrollToFolderRow(name);
  }

  /**
   * Cleanup: закрывает окно перемещения кнопкой "Cancel", если оно открыто.
   */
  async closeMoveModalIfOpen(): Promise<void> {
    if (!(await this.moveModal.count())) return;
    await this.click(this.cancelButton);
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Cleanup: снимает установленные чекбоксы у тестовых папок.
   */
  async clearCaseSelection(): Promise<void> {
    for (const name of data.itemNames) {
      const checkbox = this.getRowCheckbox(name);
      if (!(await checkbox.locator('.icon.checked').count())) continue;
      await this.click(checkbox);
      await this.checkElementCount(checkbox.locator('.icon.checked'), 0);
    }
  }

  /**
   * Cleanup: удаляет из корня Cal ID только папки, созданные этим прогоном.
   */
  async removeCreatedFolders(): Promise<void> {
    const names = this.createdFolders.filter((name) => isRunName(name));
    if (names.length === 0) return;
    await this.openCalIdRoot();
    for (const name of names) {
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Сценарий AA-900569-001: окно перемещения открывается для одного ("MOVE 1 ITEM TO")
   * и трёх ("MOVE 3 ITEMS TO") выбранных элементов и показывает папки назначения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBulkMoveModal({
    bulkMoveModalPage: page,
    expectedResult,
  }: BulkMoveModalFixtures): Promise<void> {
    const itemNames = data.itemNames;
    const firstItems = itemNames.slice(0, 1);
    const otherItems = itemNames.slice(1);
    const targetFolder = page.getTreeFolders([data.targetFolderName]);

    // Шаг 1: чекбокс у одного тестового элемента.
    for (const name of firstItems) await page.click(page.getRowCheckbox(name));
    await page.checkText(page.actionsBar, data.singleSelected);

    // Шаг 2: кнопка с иконкой стрелки.
    await page.click(page.moveActionButton);
    await page.checkText(page.moveModalTitle, data.singleTitle, data.expected.singleOpened);
    await page.checkVisibility([page.treeRoot, targetFolder], data.expected.singleFolders);
    await page.checkElementCount(page.getTreeFolders(firstItems), 0, data.expected.singleFolders);

    // Шаг 3: "Cancel" в окне "MOVE 1 ITEM TO".
    await page.click(page.cancelButton);
    await page.waitFor(page.moveModal, 'detached');

    // Шаг 4: чекбоксы ещё у двух тестовых элементов.
    for (const name of otherItems) await page.click(page.getRowCheckbox(name));
    await page.checkText(page.actionsBar, data.multipleSelected);

    // Шаг 5: кнопка с иконкой стрелки.
    await page.click(page.moveActionButton);
    await page.checkText(page.moveModalTitle, data.multipleTitle, data.expected.multipleOpened);
    await page.checkVisibility([page.treeRoot, targetFolder], data.expected.multipleFolders);
    await page.checkElementCount(page.getTreeFolders(itemNames), 0, expectedResult);
  }
}
