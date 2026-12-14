import { test, type Locator } from '@playwright/test';
import {
  TWO_DIMENSIONAL_MAPS as data,
  type TwoDimensionalCaseMap,
} from '../testdata/twoDimensionalMaps.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileReadOnlyEditorPage } from './EcuProfileReadOnlyEditorPage.js';

/**
 * Точка клика по пункту дерева мап: левая часть строки. Пункт у нижнего края дерева перекрыт
 * кнопкой сворачивания панели справа, и клик по центру строки она перехватывает.
 */
const TREE_CLICK_POSITION = { x: 12, y: 8 };

type TwoDimensionalMapsFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalMapsFixtures.js').test>[2]
>[0];

/** Данные мапы из конфигурации профиля (GET /api/ECUMapDataValue/<profileId>/<catalogId>). */
type MapDataBody = {
  type: string;
  min: number;
  max: number;
  precion: number;
  x: { id: number | null; data: number[] | null; precion: number } | null;
  y: { data: number[] | null } | null;
};

/** Точки и область 2D-графика открытой мапы. */
type ChartGeometry = { width: number; height: number; dots: Array<{ cx: number; cy: number }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Считает наибольшее расхождение двух числовых рядов одинаковой длины (NaN, если ряд не число).
 * @param actual Значения на экране.
 * @param expected Значения из конфигурации профиля.
 * @returns Наибольшее абсолютное расхождение.
 */
function countMaxDeviation(actual: number[], expected: number[]): number {
  if (actual.length !== expected.length) return Number.NaN;
  return Math.max(
    0,
    ...actual.map((value, index) => Math.abs(value - (expected.at(index) ?? NaN))),
  );
}

/**
 * ECU Editor собственного публичного профиля "AAT-REAL ECMTCM 1": мапы с 2D-графиком (таблица значений
 * и линейный график) сверяются с данными конфигурации профиля; подготовка и уборка кейса AA-900712-001.
 */
export class TwoDimensionalMapsPage extends EcuProfileReadOnlyEditorPage {
  /**
   * Возвращает имя публичного профиля кейса.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит ячейки значений открытой 2D-мапы (первая строка таблицы).
   * @returns Локатор ячеек значений.
   */
  get valueCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-0-"]');
  }

  /**
   * Находит ячейки заголовков оси X открытой мапы.
   * @returns Локатор заголовков оси X.
   */
  get axisCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-x-"]');
  }

  /**
   * Находит 2D-график открытой мапы.
   * @returns Локатор SVG графика.
   */
  get chart(): Locator {
    return this.editorPage.locator('#chart-container svg.line-chart');
  }

  /**
   * Находит точки 2D-графика открытой мапы.
   * @returns Локатор точек графика.
   */
  get chartDots(): Locator {
    return this.chart.locator('circle.chart-dot');
  }

  /**
   * Находит пункт мапы в дереве левой секции по id каталога мап.
   * @param catalogId Идентификатор мапы в каталоге.
   * @returns Локатор пункта дерева.
   */
  getTreeItem(catalogId: number): Locator {
    return this.editorPage.locator(`#main_menu_${catalogId}_title`);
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
   * Выбирает мапу в левой секции по пути в дереве "ECM MAPS" и дожидается её заголовка.
   * @param map Мапа кейса.
   */
  async selectMapByPath(map: TwoDimensionalCaseMap): Promise<void> {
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
  }

  /**
   * Читает данные мапы из конфигурации профиля через API стенда (запрос требует xsrf-заголовок).
   * @param map Мапа кейса.
   * @returns Данные мапы.
   */
  async readProfileMapData(map: TwoDimensionalCaseMap): Promise<MapDataBody> {
    const path = `/api/ECUMapDataValue/${this.caseProfile}/${map.catalogId}`;
    return test.step(`Прочитать данные мапы профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Данные мапы: HTTP ${response.status}`);
        return (await response.json()) as MapDataBody;
      }, path));
  }

  /**
   * Читает числа из ячеек таблицы открытой мапы в порядке столбцов.
   * @param cells Ячейки таблицы.
   * @returns Числа ячеек (NaN для нечислового текста).
   */
  async readCellNumbers(cells: Locator): Promise<number[]> {
    return test.step(`Прочитать значения ячеек таблицы [локатор=${cells}]`, () =>
      cells.evaluateAll((elements) =>
        elements
          .map((element) => ({
            column: Number(element.id.split('-').at(-1)),
            value: Number((element.textContent ?? '').trim() || Number.NaN),
          }))
          .sort((left, right) => left.column - right.column)
          .map((cell) => cell.value),
      ));
  }

  /**
   * Читает область построения и координаты точек 2D-графика открытой мапы.
   * @returns Размер области и точки в порядке отрисовки.
   */
  async readChartGeometry(): Promise<ChartGeometry> {
    return test.step(`Прочитать точки 2D-графика [локатор=${this.chart}]`, () =>
      this.chart.evaluate((svg) => {
        const area = svg.querySelector('.chart-background rect');
        return {
          width: Number(area?.getAttribute('width')),
          height: Number(area?.getAttribute('height')),
          dots: [...svg.querySelectorAll('circle.chart-dot')].map((dot) => ({
            cx: Number(dot.getAttribute('cx')),
            cy: Number(dot.getAttribute('cy')),
          })),
        };
      }));
  }

  /**
   * Выбирает 2D-мапу и сверяет её таблицу значений и 2D-график с данными конфигурации профиля.
   * @param map Мапа кейса.
   * @param expected Пункт Expected results.
   */
  async checkMapMatchesProfile(map: TwoDimensionalCaseMap, expected: string): Promise<void> {
    await this.selectMapByPath(map);
    await this.checkText(this.openedMapName, formatExactText(map.name), expected);

    const stored = await this.readProfileMapData(map);
    const withAxisMap = map.axisMapCatalogId !== undefined;
    // Значения 2D-мапы со своей осью — ряд y, ось X — ряд x; у осевой мапы значения — сам ряд x.
    const values = (withAxisMap ? stored.y?.data : stored.x?.data) ?? [];
    const axis = withAxisMap ? (stored.x?.data ?? []) : values.map((_, index) => index);
    await this.checkEqual(values.length > 1, true, `значения мапы "${map.name}" в профиле`);
    if (withAxisMap) {
      // Связь в интерфейсе не видна: ось X мапы — отдельная 2D-мапа дерева (данные кейса).
      await this.checkEqual(stored.x?.id, map.axisMapCatalogId, `ось X мапы "${map.name}"`);
      await this.checkElementCount(this.getTreeItem(map.axisMapCatalogId ?? 0), 1);
    }

    // Таблица значений: столько же ячеек, числа равны данным профиля с точностью отображения мапы.
    await this.checkElementCount(this.valueCells, values.length, expected);
    const valueStep = 0.5 * 10 ** -stored.precion + 1e-6;
    await this.checkBelow(
      countMaxDeviation(await this.readCellNumbers(this.valueCells), values),
      valueStep,
      `расхождение значений таблицы "${map.name}" с профилем`,
      expected,
    );
    if (withAxisMap) {
      await this.checkElementCount(this.axisCells, axis.length, expected);
      const axisStep = 0.5 * 10 ** -(stored.x?.precion ?? 0) + 1e-6;
      await this.checkBelow(
        countMaxDeviation(await this.readCellNumbers(this.axisCells), axis),
        axisStep,
        `расхождение оси X таблицы "${map.name}" с профилем`,
        expected,
      );
    } else {
      await this.checkElementCount(this.axisCells, 0, expected);
    }

    // 2D-график: точка на каждое значение; по X — значение оси (или номер точки), по Y — значение
    // в пределах min..max мапы.
    await this.checkVisibility(this.chart, expected);
    await this.checkElementCount(this.chartDots, values.length, expected);
    const chart = await this.readChartGeometry();
    const axisMin = Math.min(...axis);
    const axisMax = Math.max(...axis);
    const expectedCx = axis.map((x) => ((x - axisMin) / (axisMax - axisMin)) * chart.width);
    const expectedCy = values.map(
      (value) => (chart.height * (stored.max - value)) / (stored.max - stored.min),
    );
    await this.checkBelow(
      countMaxDeviation(
        chart.dots.map((dot) => dot.cx),
        expectedCx,
      ),
      data.chartTolerancePx,
      `расхождение точек 2D-графика "${map.name}" по X в px`,
      expected,
    );
    await this.checkBelow(
      countMaxDeviation(
        chart.dots.map((dot) => dot.cy),
        expectedCy,
      ),
      data.chartTolerancePx,
      `расхождение точек 2D-графика "${map.name}" по Y в px`,
      expected,
    );
  }

  /**
   * Выполняет вход техником A. Если стенд не довёл вход до портала (завис на транзитной странице
   * или потерял клик "Log in"), сбрасывает cookies и входит заново.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
      return;
    } catch (error) {
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
    }
    await test.step(`Очистить cookies сессии [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.context().clearCookies());
    await super.logIn();
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль "AAT-REAL ECMTCM 1" открыт в ECU Editor.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openProfileInEditor();
    await this.checkTitle(this.editorPage, `${data.profileName} - ECU Editor`);
  }

  /**
   * Закрывает ECU Editor кнопкой "Exit" без сохранения изменений. Вкладка закрывается прямо во время
   * клика, и Playwright тогда сообщает о закрытой странице: это успех, если вкладка действительно закрыта.
   */
  override async closeEditorWithExit(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor) return;
    try {
      await super.closeEditorWithExit();
    } catch (error) {
      if (!editor.isClosed()) throw error;
    }
  }

  /**
   * Сценарий AA-900712-001: в ECU Editor выбираются 2D-мапа, связанная с другим 2D-графиком, и 2D-мапа,
   * не связанная с другим 2D-графиком; таблица и график каждой сверяются с данными конфигурации профиля.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkTwoDimensionalMaps({
    twoDimensionalMapsPage: page,
    expectedResult,
  }: TwoDimensionalMapsFixtures): Promise<void> {
    const { linkedMap, standaloneMap, expected } = data;

    // Шаг 1: выбрать 2D-мапу, связанную с другим 2D-графиком; 1.1 — таблица и график по данным профиля.
    await page.checkMapMatchesProfile(linkedMap, expected.linkedMap);

    // Шаг 2: выбрать 2D-мапу, не связанную с другим 2D-графиком; 2.1 — таблица и график по данным профиля.
    await page.checkMapMatchesProfile(standaloneMap, expected.standaloneMap);
    await page.checkText(page.openedMapName, formatExactText(standaloneMap.name), expectedResult);
  }
}
