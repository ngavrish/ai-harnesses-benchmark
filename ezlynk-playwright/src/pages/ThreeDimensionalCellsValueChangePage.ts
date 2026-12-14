import { test } from '@playwright/test';
import { THREE_DIMENSIONAL_CELLS_VALUE_CHANGE as data } from '../testdata/threeDimensionalCellsValueChange.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalCellValueChangePage } from './ThreeDimensionalCellValueChangePage.js';

type CellsValueChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalCellsValueChangeFixtures.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/** Центр точки на изображении 3D-графика (по буферу распознавания нажатий) и число её пикселей. */
type PointCenter = { x: number; y: number; pixels: number };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Заменяет значения изменяемых точек мапы на новое значение, остальные оставляет как есть.
 * @param z Значения мапы: z[строка][столбец].
 * @param points Изменяемые точки.
 * @param value Новое значение.
 * @returns Значения мапы с подставленным новым значением.
 */
function replacePointValues(z: number[][], points: MapPoint[], value: number): number[][] {
  return z.map((values, y) =>
    values.map((current, x) =>
      points.some((point) => point.x === x && point.y === y) ? value : current,
    ),
  );
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", изменение значений
 * нескольких ячеек строки в таблице и на графике; подготовка и уборка кейса AA-900728-001. Вход,
 * запись команд графика, ввод "Adjust" и центр точки на изображении — как в AA-900727-001.
 */
export class ThreeDimensionalCellsValueChangePage extends ThreeDimensionalCellValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Считает наименьшее смещение центров точек на изображении 3D-графика относительно исходных.
   * @param points Точки мапы.
   * @param initial Исходные центры точек (в том же порядке).
   * @returns Наименьшее смещение, px (0, если какая-то точка не видна).
   */
  async countMinPointShift(points: MapPoint[], initial: PointCenter[]): Promise<number> {
    const shifts: number[] = [];
    for (const [index, point] of points.entries()) {
      const start = initial.at(index) ?? { x: 0, y: 0, pixels: 0 };
      shifts.push(await this.countPointShift(point, start));
    }
    return Math.min(...shifts);
  }

  /**
   * Дожидается, пока 3D-график перерисуется и центр каждой точки сместится не меньше порога.
   * @param points Точки мапы.
   * @param initial Исходные центры точек (в том же порядке).
   * @returns Наименьшее смещение центра точки, px.
   */
  async waitForPointsShift(points: MapPoint[], initial: PointCenter[]): Promise<number> {
    const countShift = this.countMinPointShift.bind(this);
    return test.step(`Дождаться перерисовки точек 3D-графика [точек=${points.length}]`, async () => {
      await expect
        .poll(() => countShift(points, initial), { timeout: plotData.selectTimeoutMs })
        .toBeGreaterThanOrEqual(data.minPointShiftPx);
      return countShift(points, initial);
    });
  }

  /**
   * Сценарий AA-900728-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, выделяются
   * ячейки строки 600 RPM в столбцах 11–74 и их значения меняются на 15.0; новые значения видны в
   * таблице, 3D-график перестроен с ними, и точки на изображении графика сместились.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCellsValueChange({
    cellsValueChangePage: page,
    expectedResult,
  }: CellsValueChangeFixtures): Promise<void> {
    const { row, columns, newValue, expected } = data;
    const { map } = plotData;
    const points = columns.map((column) => ({ x: column.x, y: row.y }));
    const target = Number(newValue);

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    const cells = points.map((point) => page.getPointCell(point));
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startAxisChangeRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; запомнить исходные данные графика и места точек.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkText(page.getRowHeader(row.y), formatExactText(row.label));
    for (const column of columns)
      await page.checkText(page.getColumnHeader(column.x), formatExactText(column.label));
    const initialTexts: string[] = [];
    for (const cell of cells) initialTexts.push(((await cell.textContent()) ?? '').trim());
    // Без отличия исходных значений от нового проверка 4.1 прошла бы без изменения.
    await page.checkEqual(
      initialTexts.every((text) => Number(text) !== target),
      true,
      `исходные значения ячеек (${initialTexts.join(', ')}) отличаются от ${newValue}`,
    );
    const initialPlot = await page.readPlotCreateData();
    const initialCenters: PointCenter[] = [];
    for (const point of points) initialCenters.push(await page.readPointCenter(point));
    await page.checkMinimum(
      Math.min(...initialCenters.map((center) => center.pixels)),
      1,
      `пикселей каждой точки строки ${row.label} на 3D-графике до изменения`,
    );

    // Шаг 3: выбрать ячейки строки 600 RPM в столбцах 11–74.
    await page.selectMapCellRange(points);
    for (const cell of cells) await page.checkClass(cell, /\bsheet-map-cell-selected\b/);

    // Шаг 4: изменить их значения на 15.0.
    const response = await page.submitAxisValue(newValue, data.adjustPrefix);
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);

    // 4.1 — таблица: каждая выделенная ячейка показывает новое значение.
    for (const cell of cells)
      await page.checkText(cell, formatExactText(newValue), expected.valuesChanged);

    // 4.1 — график: перестроен с новыми значениями этих точек, остальные данные без изменений.
    const updated = await page.readPlotUpdate();
    await page.checkDeepEqual(
      points.map((point) => updated.z.at(point.y)?.at(point.x)),
      points.map(() => target),
      `значения точек строки ${row.label} (столбцы ${columns.map((c) => c.label).join(', ')}) на 3D-графике`,
      expected.valuesChanged,
    );
    await page.checkDeepEqual(
      replacePointValues(updated.z, points, target),
      replacePointValues(initialPlot.z, points, target),
      'остальные значения мапы на 3D-графике',
      expected.valuesChanged,
    );
    await page.checkDeepEqual(
      { x: updated.x, y: updated.y },
      { x: initialPlot.x, y: initialPlot.y },
      'значения осей на 3D-графике',
      expected.valuesChanged,
    );

    // 4.1 — изображение графика: каждая из точек сместилась.
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkMinimum(
      await page.waitForPointsShift(points, initialCenters),
      data.minPointShiftPx,
      `наименьшее смещение точек строки ${row.label} на 3D-графике, px`,
      expectedResult,
    );
  }
}
