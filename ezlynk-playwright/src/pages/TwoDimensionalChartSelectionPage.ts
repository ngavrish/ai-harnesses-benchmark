import { test, type Locator } from '@playwright/test';
import { TWO_DIMENSIONAL_CHART_SELECTION as data } from '../testdata/twoDimensionalChartSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileParameterMapPage } from './EcuProfileParameterMapPage.js';

/**
 * Точка клика по пункту дерева мап: левая часть строки. Пункт у нижнего края дерева перекрыт
 * кнопкой сворачивания панели справа, и клик по центру строки она перехватывает.
 */
const TREE_CLICK_POSITION = { x: 12, y: 8 };

type ChartSelectionFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalChartSelectionFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", выбор точек
 * на графике (одной и нескольких с Ctrl) и их выделение в таблице; подготовка и уборка кейса
 * AA-900713-001. Черновой профиль и Cleanup — как в AA-900710-001 (копия "AAT-REAL pub 5").
 */
export class TwoDimensionalChartSelectionPage extends EcuProfileParameterMapPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит 2D-график открытой мапы.
   * @returns Локатор SVG графика.
   */
  get chart(): Locator {
    return this.editorPage.locator('#chart-container svg.line-chart');
  }

  /**
   * Находит точки 2D-графика без маркеров выделения (по точке на значение мапы).
   * @returns Локатор точек графика.
   */
  get chartPoints(): Locator {
    return this.chart.locator('circle.chart-dot:not(.selected)');
  }

  /**
   * Находит маркеры выделенных точек 2D-графика.
   * @returns Локатор выделенных точек.
   */
  get selectedChartPoints(): Locator {
    return this.chart.locator('circle.chart-dot.selected');
  }

  /**
   * Находит ячейки значений таблицы открытой 2D-мапы.
   * @returns Локатор ячеек значений.
   */
  get valueCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-0-"]');
  }

  /**
   * Находит выделенные ячейки таблицы открытой мапы.
   * @returns Локатор выделенных ячеек.
   */
  get selectedCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
  }

  /**
   * Находит ячейку значения таблицы по номеру точки.
   * @param index Номер точки (с 0).
   * @returns Локатор ячейки.
   */
  getValueCell(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-0-${index}`);
  }

  /**
   * Находит маркер выделения в координатах точки графика.
   * @param point Координаты точки (атрибуты cx, cy).
   * @param point.cx Координата X точки.
   * @param point.cy Координата Y точки.
   * @returns Локатор маркера выделения.
   */
  getSelectedChartPointAt(point: { cx: string; cy: string }): Locator {
    return this.chart.locator(`circle.chart-dot.selected[cx="${point.cx}"][cy="${point.cy}"]`);
  }

  /**
   * Находит дочерний узел дерева мап по имени.
   * @param parent Родительский узел.
   * @param name Имя дочернего узла.
   * @returns Локатор узла.
   */
  getTreeChild(parent: Locator, name: string): Locator {
    return parent
      .locator('[id$="_groups"]')
      .first()
      .locator(':scope > .catalog')
      .filter({
        has: this.editorPage.locator(':scope > .menu-item-name .name-fullname', {
          hasText: formatExactText(name),
        }),
      });
  }

  /**
   * Раскрывает свёрнутую группу узла дерева мап одним кликом и дожидается её показа.
   * @param node Узел дерева.
   */
  async expandCollapsedGroup(node: Locator): Promise<void> {
    const groups = node.locator('[id$="_groups"]').first();
    if (await groups.isVisible()) return;
    await node
      .locator(':scope > .menu-item-name')
      .click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
    await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
  }

  /**
   * Раскрывает узел дерева мап, если его группа скрыта: клик в занятом загрузкой редакторе
   * обрабатывается с задержкой, повторный клик по раскрытому узлу свернул бы его.
   * @param node Узел дерева.
   * @param name Имя узла.
   */
  async expandTreeNode(node: Locator, name: string): Promise<void> {
    const groups = node.locator('[id$="_groups"]').first();
    await test.step(`Открыть узел дерева мап [узел=${name}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible()))
          await node
            .locator(':scope > .menu-item-name')
            .click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
        await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу кейса в левой секции по пути в дереве "ECM MAPS" и дожидается её графика.
   */
  async selectCaseMap(): Promise<void> {
    const { map } = data;
    await this.expandMapRoot();
    let node = this.mapRoot;
    const ancestors: Locator[] = [];
    for (const [index, name] of map.path.entries()) {
      node = this.getTreeChild(node, name);
      if (index < map.path.length - 1) {
        await this.expandTreeNode(node, name);
        ancestors.push(node);
      }
    }
    const header = this.openedMapName.filter({ hasText: formatExactText(map.name) });
    const title = node.locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${map.name}]`, () =>
      expect(async () => {
        // Запоздалый клик раскрытия мог свернуть группу пути: она раскрывается заново.
        for (const ancestor of ancestors) await this.expandCollapsedGroup(ancestor);
        if (!(await header.isVisible()))
          await title.click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.chartPoints.first());
  }

  /**
   * Читает координаты точки 2D-графика (атрибуты cx, cy).
   * @param index Номер точки (с 0).
   * @returns Координаты точки.
   */
  async readChartPoint(index: number): Promise<{ cx: string; cy: string }> {
    const point = this.chartPoints.nth(index);
    return test.step(`Прочитать координаты точки 2D-графика [точка=${index}]`, async () => ({
      cx: (await point.getAttribute('cx')) ?? '',
      cy: (await point.getAttribute('cy')) ?? '',
    }));
  }

  /**
   * Нажимает точку 2D-графика с зажатой клавишей.
   * @param index Номер точки (с 0).
   * @param key Клавиша-модификатор.
   */
  async clickChartPointWithKey(index: number, key: typeof data.multiSelectKey): Promise<void> {
    const point = this.chartPoints.nth(index);
    await this.performAction(
      `Нажать точку 2D-графика с клавишей [точка=${index}, клавиша=${key}]`,
      () => point.click({ modifiers: [key] }),
      true,
    );
  }

  /**
   * Выбирает соседние ячейки таблицы протяжкой мыши: нажатие на первой, проход по следующим,
   * отпускание на последней.
   * @param indexes Номера соседних ячеек (с 0) по порядку.
   */
  async selectCellRange(indexes: number[]): Promise<void> {
    const cells = indexes.map((index) => this.getValueCell(index));
    const mouse = this.editorPage.mouse;
    await this.performAction(
      `Выбрать ячейки таблицы протяжкой мыши [ячейки=${indexes.join(',')}]`,
      async () => {
        const [first, ...rest] = cells;
        await first?.hover();
        await mouse.down();
        for (const cell of rest) await cell.hover();
        await mouse.up();
      },
      true,
    );
  }

  /**
   * Проверяет, что выбраны ровно указанные точки: маркеры выделения на графике в координатах этих
   * точек и выделенные ячейки таблицы с теми же номерами.
   * @param indexes Номера выбранных точек (с 0).
   * @param expected Пункт Expected results.
   */
  async checkPointsSelected(indexes: number[], expected: string): Promise<void> {
    await this.checkElementCount(this.selectedChartPoints, indexes.length, expected);
    for (const index of indexes)
      await this.checkElementCount(
        this.getSelectedChartPointAt(await this.readChartPoint(index)),
        1,
        expected,
      );
    await this.checkElementCount(this.selectedCells, indexes.length, expected);
    for (const index of indexes)
      await this.checkClass(this.getValueCell(index), /\bsheet-map-cell-selected\b/, expected);
  }

  /**
   * Сценарий AA-900713-001: в ECU Editor чернового профиля выбирается мапа с 2D-графиком, на графике
   * выбирается одна точка, затем ещё две с клавишей Ctrl; точки выделены на графике и в таблице.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkChartPointSelection({
    chartSelectionPage: page,
    expectedResult,
  }: ChartSelectionFixtures): Promise<void> {
    const { map, firstPoint, extraPoints, multiSelectKey, expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(page.caseCopyName));

    // Шаг 2: выбрать мапу с 2D-графиком в левой секции; до шага 3 точек не выбрано.
    await page.selectCaseMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkElementCount(page.chartPoints, map.pointsCount);
    await page.checkElementCount(page.valueCells, map.pointsCount);
    await page.checkElementCount(page.selectedChartPoints, 0);
    await page.checkElementCount(page.selectedCells, 0);

    // Шаг 3: выбрать на графике одну точку; 3.1 — точка выбрана на графике и в таблице.
    await page.click(page.chartPoints.nth(firstPoint));
    await page.checkPointsSelected([firstPoint], expected.singlePoint);

    // Шаг 4: выбрать ещё две точки с зажатой Ctrl; 4.1 — выбраны все три на графике и в таблице.
    for (const index of extraPoints) await page.clickChartPointWithKey(index, multiSelectKey);
    const selected = [firstPoint, ...extraPoints];
    await page.checkPointsSelected(selected, expected.multiSelect);
    await page.checkElementCount(page.selectedCells, selected.length, expectedResult);
  }
}
