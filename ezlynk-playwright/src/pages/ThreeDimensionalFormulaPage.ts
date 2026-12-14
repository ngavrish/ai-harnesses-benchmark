import { test } from '@playwright/test';
import { THREE_DIMENSIONAL_FORMULA as data } from '../testdata/threeDimensionalFormula.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalCellsValueChangePage } from './ThreeDimensionalCellsValueChangePage.js';

type FormulaFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalFormulaFixtures.js').test>[2]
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
 * Заменяет значения изменяемых точек мапы нулями, остальные оставляет как есть: так сравниваются
 * значения мапы вне выбранных ячеек.
 * @param z Значения мапы: z[строка][столбец].
 * @param points Изменяемые точки.
 * @returns Значения мапы без изменяемых точек.
 */
function maskPointValues(z: number[][], points: MapPoint[]): number[][] {
  return z.map((values, y) =>
    values.map((current, x) =>
      points.some((point) => point.x === x && point.y === y) ? 0 : current,
    ),
  );
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", применение формулы к
 * ячейкам строки и её результат в таблице и на графике; подготовка и уборка кейса AA-900729-001.
 * Выбор ячеек протяжкой, поле "Adjust", запись команд графика и центры точек — как в AA-900728-001.
 */
export class ThreeDimensionalFormulaPage extends ThreeDimensionalCellsValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Считает смещения центров точек на изображении 3D-графика относительно исходных.
   * @param points Точки мапы.
   * @param initial Исходные центры точек (в том же порядке).
   * @returns Смещения, px (0 для невидимой точки).
   */
  async countPointShifts(points: MapPoint[], initial: PointCenter[]): Promise<number[]> {
    const shifts: number[] = [];
    for (const [index, point] of points.entries()) {
      const start = initial.at(index) ?? { x: 0, y: 0, pixels: 0 };
      shifts.push(await this.countPointShift(point, start));
    }
    return shifts;
  }

  /**
   * Дожидается, пока 3D-график перерисуется: каждая точка сместилась не меньше малого порога, а
   * наибольшее смещение — не меньше заметного.
   * @param points Точки мапы.
   * @param initial Исходные центры точек (в том же порядке).
   * @returns Смещения центров точек, px.
   */
  async waitForFormulaShifts(points: MapPoint[], initial: PointCenter[]): Promise<number[]> {
    const countShifts = this.countPointShifts.bind(this);
    return test.step(`Дождаться перерисовки точек 3D-графика [точек=${points.length}]`, async () => {
      await expect
        .poll(
          async () => {
            const shifts = await countShifts(points, initial);
            return (
              Math.min(...shifts) >= data.minPointShiftPx &&
              Math.max(...shifts) >= data.maxPointShiftPx
            );
          },
          { timeout: plotData.selectTimeoutMs },
        )
        .toBe(true);
      return countShifts(points, initial);
    });
  }

  /**
   * Сценарий AA-900729-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, выделяются
   * ячейки строки 600 RPM в столбцах 11–74 и к ним применяется формула "*1.2"; каждая ячейка таблицы
   * показывает прежнее значение × 1.2, 3D-график перестроен с этими значениями, точки на его
   * изображении сместились.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkFormulaApplied({
    formulaPage: page,
    expectedResult,
  }: FormulaFixtures): Promise<void> {
    const { row, columns, expected } = data;
    const { map } = plotData;
    const points = columns.map((column) => ({ x: column.x, y: row.y }));
    const formula = `${data.formulaOperator}${data.formulaOperand}`;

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
    const targets: { value: number; text: string }[] = [];
    for (const cell of cells) {
      const initialText = ((await cell.textContent()) ?? '').trim();
      // Редактор применяет формулу к показанному значению ячейки.
      const value = Number(initialText) * data.factor;
      const text = value.toFixed(data.precision);
      // Без отличия исходного текста от результата формулы проверка 3.1 прошла бы без изменения.
      await page.checkEqual(
        initialText !== text && !Number.isNaN(value),
        true,
        `исходное значение ячейки (${initialText}) отличается от результата формулы ${formula}`,
      );
      targets.push({ value, text });
    }
    const initialPlot = await page.readPlotCreateData();
    const initialCenters: PointCenter[] = [];
    for (const point of points) initialCenters.push(await page.readPointCenter(point));
    await page.checkMinimum(
      Math.min(...initialCenters.map((center) => center.pixels)),
      1,
      `пикселей каждой точки строки ${row.label} на 3D-графике до формулы`,
    );

    // Шаг 3: выбрать ячейки строки 600 RPM в столбцах 11–74 и применить формулу.
    await page.selectMapCellRange(points);
    for (const cell of cells) await page.checkClass(cell, /\bsheet-map-cell-selected\b/);
    const response = await page.submitAxisValue(data.formulaOperand, data.formulaOperator);

    // 3.1 — формула применена: стенд принял сохранение мапы.
    await page.checkEqual(
      response.ok(),
      true,
      `сохранение мапы "${map.name}" после формулы ${formula}`,
      expected.formulaApplied,
    );

    // 3.1 — таблица: каждая выбранная ячейка показывает значение по формуле.
    for (const [index, cell] of cells.entries())
      await page.checkText(
        cell,
        formatExactText(targets.at(index)?.text ?? ''),
        expected.formulaApplied,
      );

    // 3.1 — график: перестроен со значениями точек по формуле, остальные данные без изменений.
    const updated = await page.readPlotUpdate();
    for (const [index, point] of points.entries()) {
      const target = targets.at(index)?.value ?? Number.NaN;
      const actual = updated.z.at(point.y)?.at(point.x) ?? Number.NaN;
      await page.checkBelow(
        Math.abs(actual - target),
        data.plotTolerance,
        `отклонение точки ${row.label}/${columns.at(index)?.label ?? ''} на 3D-графике (${actual}) от ${target}`,
        expected.formulaApplied,
      );
    }
    await page.checkDeepEqual(
      maskPointValues(updated.z, points),
      maskPointValues(initialPlot.z, points),
      'остальные значения мапы на 3D-графике',
      expected.formulaApplied,
    );
    await page.checkDeepEqual(
      { x: updated.x, y: updated.y },
      { x: initialPlot.x, y: initialPlot.y },
      'значения осей на 3D-графике',
      expected.formulaApplied,
    );

    // 3.1 — изображение графика: каждая из точек сместилась, а наибольший сдвиг заметен.
    const shifts = await page.waitForFormulaShifts(points, initialCenters);
    await page.checkMinimum(
      Math.max(...shifts),
      data.maxPointShiftPx,
      `наибольшее смещение точек строки ${row.label} на 3D-графике, px`,
      expected.formulaApplied,
    );
    // expectedResult — текст пункта 3.1 из uiExpectedResults.json.
    await page.checkMinimum(
      Math.min(...shifts),
      data.minPointShiftPx,
      `наименьшее смещение точек строки ${row.label} на 3D-графике, px`,
      expectedResult,
    );
  }
}
