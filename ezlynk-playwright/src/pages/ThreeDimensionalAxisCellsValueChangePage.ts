import { THREE_DIMENSIONAL_AXIS_CELLS_VALUE_CHANGE as data } from '../testdata/threeDimensionalAxisCellsValueChange.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { ThreeDimensionalAxisValueChangePage } from './ThreeDimensionalAxisValueChangePage.js';

type AxisCellsValueChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalAxisCellsValueChangeFixtures.js').test>[2]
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
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", выбор трёх соседних
 * ячеек значений оси X и изменение их значений в таблице и на графике; подготовка и уборка кейса
 * AA-900726-001. Запись команд графика и ввод "Adjust" — как в AA-900725-001.
 */
export class ThreeDimensionalAxisCellsValueChangePage extends ThreeDimensionalAxisValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Выбирает соседние ячейки значений оси X (заголовки столбцов) протяжкой мыши от первой к последней.
   * @param indexes Индексы столбцов по порядку.
   */
  async selectAxisCellRange(indexes: number[]): Promise<void> {
    const headers = indexes.map((index) => this.getColumnHeader(index));
    const mouse = this.editorPage.mouse;
    await this.performAction(
      `Выбрать ячейки оси протяжкой мыши [столбцы=${indexes.join(',')}]`,
      async () => {
        const [first, ...rest] = headers;
        await first?.hover();
        await mouse.down();
        for (const header of rest) await header.hover();
        await mouse.up();
      },
      true,
    );
  }

  /**
   * Сценарий AA-900726-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, в таблице
   * выбираются три соседние ячейки значений оси X и их значения меняются; новые значения видны в таблице,
   * 3D-график перестроен с ними, и точки этих столбцов на изображении графика сместились.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkAxisCellsValueChange({
    axisCellsValueChangePage: page,
    expectedResult,
  }: AxisCellsValueChangeFixtures): Promise<void> {
    const { axisCells, delta, expected } = data;
    const { map } = plotData;
    const indexes = axisCells.map((cell) => cell.index);

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startAxisChangeRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; запомнить исходные данные графика и места столбцов.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    for (const cell of axisCells)
      await page.checkText(page.getColumnHeader(cell.index), formatExactText(cell.label));
    const initialPlot = await page.readPlotCreateData();
    const columnPoints = map.pointsCount / initialPlot.y.length;
    const initialColumns = [];
    for (const index of indexes) {
      const center = await page.readColumnCenter(index);
      await page.checkEqual(
        center.points,
        columnPoints,
        `видимых точек столбца ${index} на 3D-графике до изменения`,
      );
      initialColumns.push(center);
    }

    // Шаг 3: выбрать три соседние ячейки значений оси X.
    await page.selectAxisCellRange(indexes);
    for (const index of indexes)
      await page.checkClass(page.getColumnHeader(index), /\bsheet-map-cell-axis-selected\b/);
    await page.checkDeepEqual(
      await page.readAxisSelection(),
      { itemsAxisX: indexes, itemsAxisY: [] },
      'выбор ячеек оси, переданный 3D-графику',
    );

    // Шаг 4: изменить значения выбранных ячеек оси.
    const response = await page.submitAxisValue(String(delta), data.adjustPrefix);
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);
    const expectedX = initialPlot.x.map((value, index) =>
      indexes.includes(index) ? value + delta : value,
    );

    // 4.1 — таблица: каждая выбранная ячейка оси показывает новое значение (точность оси — 0 знаков).
    for (const index of indexes)
      await page.checkText(
        page.getColumnHeader(index),
        formatExactText(String(Math.round(expectedX[index] ?? Number.NaN))),
        expected.valuesChanged,
      );

    // 4.1 — график: перестроен с новыми значениями выбранных ячеек оси, остальные данные без изменений.
    const updated = await page.readPlotUpdate();
    for (const index of indexes)
      await page.checkBelow(
        Math.abs((updated.x.at(index) ?? Number.NaN) - (expectedX[index] ?? Number.NaN)),
        data.axisTolerance,
        `отклонение значения оси X[${index}] на 3D-графике от ${expectedX[index]}`,
        expected.valuesChanged,
      );
    await page.checkDeepEqual(
      updated.x.filter((_, index) => !indexes.includes(index)),
      initialPlot.x.filter((_, index) => !indexes.includes(index)),
      'остальные значения оси X на 3D-графике',
      expected.valuesChanged,
    );
    await page.checkDeepEqual(
      updated.y,
      initialPlot.y,
      'значения оси Y на 3D-графике',
      expected.valuesChanged,
    );
    await page.checkDeepEqual(
      updated.z,
      initialPlot.z,
      'значения мапы на 3D-графике',
      expected.valuesChanged,
    );

    // 4.1 — изображение графика: точки каждого выбранного столбца сместились и все видны.
    const pointsAfter: number[] = [];
    for (const [position, index] of indexes.entries()) {
      const initial = initialColumns[position];
      if (!initial) throw new Error(`Нет исходного центра столбца ${index}`);
      const shift = await page.waitForColumnShift(index, initial);
      await page.checkMinimum(
        shift,
        data.minColumnShiftPx,
        `смещение точек столбца ${index} на 3D-графике, px`,
        expected.valuesChanged,
      );
      pointsAfter.push((await page.readColumnCenter(index)).points);
    }
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkDeepEqual(
      pointsAfter,
      indexes.map(() => columnPoints),
      `видимых точек столбцов ${indexes.join(',')} на 3D-графике после изменения`,
      expectedResult,
    );
  }
}
