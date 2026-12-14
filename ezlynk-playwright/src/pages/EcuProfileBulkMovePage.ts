import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_BULK_MOVE as data } from '../testdata/ecuProfileBulkMove.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileBulkMoveModalPage } from './EcuProfileBulkMoveModalPage.js';

type BulkMoveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileBulkMoveFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: подтверждённое перемещение выбранных элементов в другую папку (кейс AA-900571-001). */
export class EcuProfileBulkMovePage extends EcuProfileBulkMoveModalPage {
  /** true, пока тестовые элементы лежат в папке назначения (для Cleanup). */
  itemsInTarget = false;

  /**
   * Находит кнопку "Move" окна перемещения, доступную после выбора папки.
   * @returns Локатор активной кнопки "Move".
   */
  get moveButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button:not(.disabled)')
      .filter({ hasText: data.moveButton });
  }

  /**
   * Находит строки папок текущей таблицы по именам.
   * @param names Имена папок.
   * @returns Локатор строк с любым из этих имён.
   */
  getFolderRows(names: string[]): Locator {
    const selector = names
      .map(
        (name) => `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      )
      .join(', ');
    return this.listRows.filter({ has: this.page.locator(selector) });
  }

  /**
   * Выполняет Preconditions: вход техником A, папка назначения и два тестовых элемента (папки)
   * в корне Cal ID на вкладке PUBLIC, строки тестовых элементов подгружены в таблицу.
   */
  async prepareBulkMove(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    for (const name of [data.targetFolderName, ...data.itemNames])
      await this.createRootFolder(name);
    for (const name of data.itemNames) await this.scrollToFolderRow(name);
  }

  /**
   * Нажимает "Move" в окне перемещения и дожидается ответа API перемещения.
   */
  async submitMove(): Promise<void> {
    const moved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.move &&
        response.ok(),
    );
    await this.click(this.moveButton);
    await moved;
  }

  /**
   * Открывает папку текущей таблицы по ссылке в её строке.
   * @param name Имя папки.
   */
  async openFolderByName(name: string): Promise<void> {
    await this.scrollToFolderRow(name);
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    await test.step(`Дождаться открытия папки [папка=${name}]`, () =>
      this.page.waitForURL(/\/folder\/\d+/));
    await this.waitFor(this.newButton);
  }

  /**
   * Cleanup: из папки назначения переносит оба тестовых элемента обратно в корень Cal ID.
   */
  async restoreItemsToRoot(): Promise<void> {
    if (!this.itemsInTarget) return;
    await this.openCalIdRoot();
    await this.openFolderByName(data.targetFolderName);
    for (const name of data.itemNames) await this.click(this.getRowCheckbox(name));
    await this.click(this.moveActionButton);
    await this.click(this.treeRoot);
    await this.submitMove();
    await this.waitFor(this.moveModal, 'detached');
    this.itemsInTarget = false;
  }

  /**
   * Cleanup: удаляет из корня Cal ID только папки этого прогона; если элементы не удалось вернуть,
   * они удаляются вместе с папкой назначения.
   */
  async removeMoveFolders(): Promise<void> {
    const order = this.itemsInTarget
      ? [data.targetFolderName]
      : [...data.itemNames, data.targetFolderName];
    const names = order.filter((name) => this.createdFolders.includes(name) && isRunName(name));
    if (names.length === 0) return;
    await this.openCalIdRoot();
    for (const name of names) {
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Сценарий AA-900571-001: два выбранных элемента после выбора папки "AA-900571-target"
   * и нажатия "Move" исчезают из текущей папки и отображаются в папке назначения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBulkMove({
    bulkMovePage: page,
    expectedResult,
  }: BulkMoveFixtures): Promise<void> {
    const itemRows = page.getFolderRows(data.itemNames);
    const targetFolder = page.getTreeFolders([data.targetFolderName]);

    // Шаг 1: чекбоксы у двух тестовых элементов.
    for (const name of data.itemNames) await page.click(page.getRowCheckbox(name));
    await page.checkText(page.actionsBar, data.selectedText);

    // Шаг 2: кнопка с иконкой стрелки.
    await page.click(page.moveActionButton);
    await page.checkText(page.moveModalTitle, data.moveTitle, data.expected.modalOpened);

    // Шаг 3: папка "AA-900571-target" в окне "MOVE 2 ITEMS TO".
    await page.click(targetFolder);
    await page.checkClass(targetFolder, data.selectedClass, data.expected.targetTicked);
    await page.checkElementCount(
      targetFolder.locator(data.tickIcon),
      1,
      data.expected.targetTicked,
    );

    // Шаг 4: "Move" в окне "MOVE 2 ITEMS TO".
    await page.submitMove();
    page.itemsInTarget = true;
    await page.checkElementCount(page.moveModal, 0, data.expected.modalClosed);
    await page.checkElementCount(itemRows, 0, data.expected.itemsGone);

    // Шаг 5: открыть папку "AA-900571-target".
    await page.openFolderByName(data.targetFolderName);
    await page.checkVisibility(
      data.itemNames.map((name) => page.getFolderRow(name)),
      data.expected.itemsInTarget,
    );
    await page.checkElementCount(itemRows, data.itemNames.length, expectedResult);
  }
}
