import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_DRAG_MOVE as data } from '../testdata/ecuProfileDragMove.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileBulkMovePage } from './EcuProfileBulkMovePage.js';

type DragMoveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDragMoveFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: перемещение элементов перетаскиванием на папку (кейс AA-900574-001). */
export class EcuProfileDragMovePage extends EcuProfileBulkMovePage {
  /** Тестовые элементы, перенесённые в папку назначения (для Cleanup). */
  draggedItems: string[] = [];

  /**
   * Находит ссылку имени в строке папки текущей таблицы.
   * @param name Имя папки.
   * @returns Локатор ссылки имени.
   */
  getFolderNameLink(name: string): Locator {
    return this.getFolderRow(name).locator('.profile-name-link');
  }

  /**
   * Читает координаты центра элемента на экране.
   * @param locator Элемент страницы.
   * @returns Координаты центра элемента.
   */
  async readCenter(locator: Locator): Promise<{ x: number; y: number }> {
    const box = await locator.boundingBox();
    if (!box) throw new Error(`Элемент не отображается: ${locator}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /**
   * Перетаскивает строку элемента мышью на строку папки и дожидается ответа API перемещения.
   * @param itemName Имя перетаскиваемого элемента.
   * @param targetName Имя папки назначения.
   */
  async performDrag(itemName: string, targetName: string): Promise<void> {
    const source = this.getFolderNameLink(itemName);
    const target = this.getFolderNameLink(targetName);
    await this.scrollToFolderRow(targetName);
    await this.scrollToFolderRow(itemName);
    const moved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.move &&
        response.ok(),
    );
    await test.step(`Выполнить перетаскивание [элемент=${itemName}, папка=${targetName}]`, async () => {
      await source.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      const from = await this.readCenter(source);
      await this.page.mouse.move(from.x, from.y);
      await this.page.mouse.down();
      await this.page.mouse.move(from.x + data.dragStartOffsetPx, from.y + data.dragStartOffsetPx, {
        steps: 5,
      });
      const to = await this.readCenter(target);
      await this.page.mouse.move(to.x, to.y, { steps: data.dragSteps });
      await this.page.mouse.up();
    });
    await moved;
  }

  /**
   * Выполняет Preconditions: вход техником A, папка назначения и три тестовых элемента (папки)
   * в корне Cal ID на вкладке PUBLIC, строки тестовых элементов подгружены в таблицу.
   */
  async prepareDragMove(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    for (const name of [data.targetFolderName, ...data.itemNames])
      await this.createRootFolder(name);
    for (const name of data.itemNames) await this.scrollToFolderRow(name);
  }

  /**
   * Cleanup кейса: в папке назначения отмечает перемещённые элементы, нажимает кнопку со стрелкой,
   * выбирает корень Cal ID в окне "MOVE 3 ITEMS TO" и нажимает "Move".
   */
  async restoreDraggedItems(): Promise<void> {
    if (this.draggedItems.length === 0) return;
    await this.openCalIdRoot();
    await this.openFolderByName(data.targetFolderName);
    for (const name of this.draggedItems) await this.click(this.getRowCheckbox(name));
    await this.click(this.moveActionButton);
    await this.click(this.treeRoot);
    await this.submitMove();
    await this.waitFor(this.moveModal, 'detached');
    this.draggedItems = [];
  }

  /**
   * Cleanup: удаляет из корня Cal ID только папки этого прогона; элементы, которые не удалось
   * вернуть, удаляются вместе с папкой назначения.
   */
  async removeDragFolders(): Promise<void> {
    const inRoot = data.itemNames.filter((name) => !this.draggedItems.includes(name));
    const names = [...inRoot, data.targetFolderName].filter(
      (name) => this.createdFolders.includes(name) && isRunName(name),
    );
    if (names.length === 0) return;
    await this.openCalIdRoot();
    for (const name of names) {
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Сценарий AA-900574-001: один перетащенный элемент, а затем два выбранных элемента, перетащенные
   * за один из них, исчезают из текущей папки и отображаются в папке "AA-900574-target".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDragMove({
    dragMovePage: page,
    expectedResult,
  }: DragMoveFixtures): Promise<void> {
    const firstItem = data.singleItemName;
    const otherItems = data.selectedItemNames;

    // Шаг 1: перетащить один тестовый элемент на папку "AA-900574-target".
    await page.performDrag(firstItem, data.targetFolderName);
    page.draggedItems.push(firstItem);
    await page.checkElementCount(page.getFolderRows([firstItem]), 0, data.expected.singleGone);

    // Шаг 2: чекбоксы у двух оставшихся тестовых элементов.
    for (const name of otherItems) await page.click(page.getRowCheckbox(name));
    await page.checkText(page.actionsBar, data.selectedText);

    // Шаг 3: перетащить один из выбранных элементов на папку "AA-900574-target".
    await page.performDrag(data.draggedSelectedName, data.targetFolderName);
    page.draggedItems.push(...otherItems);
    await page.checkElementCount(page.getFolderRows(otherItems), 0, data.expected.selectedGone);

    // Шаг 4: открыть папку "AA-900574-target".
    await page.openFolderByName(data.targetFolderName);
    await page.checkVisibility(
      data.itemNames.map((name) => page.getFolderRow(name)),
      data.expected.allInTarget,
    );
    await page.checkElementCount(
      page.getFolderRows(data.itemNames),
      data.itemNames.length,
      expectedResult,
    );
  }
}
