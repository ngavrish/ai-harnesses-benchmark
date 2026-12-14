import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as editorData } from '../testdata/ecuProfileDraftEditor.js';
import { TWO_DIMENSIONAL_CELL_VALUE_CHANGE as data } from '../testdata/twoDimensionalCellValueChange.js';
import { TWO_DIMENSIONAL_CHART_SELECTION as chartData } from '../testdata/twoDimensionalChartSelection.js';
import { TwoDimensionalChartSelectionPage } from './TwoDimensionalChartSelectionPage.js';

type CellValueChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalCellValueChangeFixtures.js').test>[2]
>[0];

type MapScaleBody = { min: number; max: number; precion: number; values: number[] };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", изменение
 * значения одной ячейки и его отображение в таблице и на графике; подготовка и уборка кейса
 * AA-900715-001. Черновой профиль, выбор мапы и локаторы точек — как в AA-900713-001.
 */
export class TwoDimensionalCellValueChangePage extends TwoDimensionalChartSelectionPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит поле "Adjust" активной панели таблицы (значение выделенных ячеек).
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active #adjustInput');
  }

  /**
   * Находит область построения 2D-графика.
   * @returns Локатор прямоугольника области графика.
   */
  get chartArea(): Locator {
    return this.chart.locator('.chart-background rect');
  }

  /**
   * Читает шкалу мапы чернового профиля (min, max, точность) и её сохранённые значения через API
   * стенда.
   * @returns Шкала и значения мапы.
   */
  async readMapScale(): Promise<MapScaleBody> {
    const path = `${editorData.api.mapValue}${this.caseCopyId}/${chartData.map.catalogId}`;
    return test.step(`Прочитать шкалу мапы профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Данные мапы: HTTP ${response.status}`);
        const body = (await response.json()) as Omit<MapScaleBody, 'values'> & {
          x?: { data?: number[] };
        };
        return { min: body.min, max: body.max, precion: body.precion, values: body.x?.data ?? [] };
      }, path));
  }

  /**
   * Читает высоту области построения 2D-графика.
   * @returns Высота области в единицах SVG.
   */
  async readChartHeight(): Promise<number> {
    return test.step(`Прочитать высоту области 2D-графика [локатор=${this.chartArea}]`, async () =>
      Number(await this.chartArea.getAttribute('height')));
  }

  /**
   * Выбирает ячейку таблицы, вводит её новое значение в поле "Adjust" и дожидается ответа стенда на
   * сохранение мапы.
   * @param index Номер ячейки (с 0).
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение мапы.
   */
  async applyCellValue(index: number, value: string): Promise<Response> {
    const cell = this.getValueCell(index);
    await this.click(cell);
    await this.checkClass(cell, /\bsheet-map-cell-selected\b/);
    return this.submitAdjustValue(`${data.adjustPrefix}${value}`);
  }

  /**
   * Вводит выражение в поле "Adjust" для выделенных ячеек, нажимает Enter и дожидается ответа стенда
   * на сохранение мапы.
   * @param input Выражение поля "Adjust" ("=160", "+10" и т. п.).
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitAdjustValue(input: string): Promise<Response> {
    const prefix = `${editorData.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: editorData.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.fill(this.adjustInput, input);
    await this.press(this.adjustInput, 'Enter');
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
  }

  /**
   * Сценарий AA-900715-001: в ECU Editor чернового профиля выбирается мапа с 2D-графиком и меняется
   * значение одной ячейки; новое значение видно в таблице, точка этой ячейки на графике стоит на его
   * высоте по шкале мапы.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCellValueChange({
    cellValueChangePage: page,
    expectedResult,
  }: CellValueChangeFixtures): Promise<void> {
    const { cell, newValue, expected } = data;
    const { map } = chartData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));

    // Шаг 2: выбрать мапу с 2D-графиком в левой секции; запомнить исходное значение ячейки и точку.
    await page.selectCaseMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkElementCount(page.chartPoints, map.pointsCount);
    await page.checkElementCount(page.valueCells, map.pointsCount);
    const valueCell = page.getValueCell(cell);
    const point = page.chartPoints.nth(cell);
    const initialText = ((await valueCell.textContent()) ?? '').trim();
    const initialPoint = await page.readChartPoint(cell);
    // Без отличия исходного значения от нового проверка 3.1 прошла бы без изменения.
    await page.checkEqual(initialText !== newValue, true, `исходное значение ячейки ${cell}`);

    // Шаг 3: изменить значение одной ячейки.
    const response = await page.applyCellValue(cell, newValue);
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);

    // 3.1 — таблица: ячейка показывает новое значение.
    await page.checkText(valueCell, formatExactText(newValue), expected.valueChanged);

    // 3.1 — график: точка ячейки сместилась и стоит на высоте нового значения по шкале мапы.
    await page.checkAttribute(point, 'cy', initialPoint.cy, { not: true }, expected.valueChanged);
    const scale = await page.readMapScale();
    const height = await page.readChartHeight();
    const range = scale.max - scale.min;
    const expectedCy = (height * (scale.max - Number(newValue))) / range;
    // Стенд хранит значение с шагом квантования: допуск — полшага точности мапы.
    const tolerance = (height * 0.5 * 10 ** -scale.precion) / range;
    const actualCy = Number((await page.readChartPoint(cell)).cy);
    await page.checkBelow(
      Math.abs(actualCy - expectedCy),
      tolerance,
      `отклонение высоты точки ${cell} от значения ${newValue} (ожидается cy≈${expectedCy})`,
      expected.valueChanged,
    );
    await page.checkElementCount(page.chartPoints, map.pointsCount, expectedResult);
  }
}
