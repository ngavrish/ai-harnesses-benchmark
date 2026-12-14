import { TWO_DIMENSIONAL_CELLS_VALUE_CHANGE as data } from '../testdata/twoDimensionalCellsValueChange.js';
import { TWO_DIMENSIONAL_CHART_SELECTION as chartData } from '../testdata/twoDimensionalChartSelection.js';
import { TwoDimensionalCellValueChangePage } from './TwoDimensionalCellValueChangePage.js';

type CellsValueChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalCellsValueChangeFixtures.js').test>[2]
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
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", изменение
 * значений трёх первых ячеек и их отображение в таблице и на графике; подготовка и уборка кейса
 * AA-900716-001. Черновой профиль, поле "Adjust" и шкала мапы — как в AA-900715-001, выбор ячеек
 * протяжкой — как в AA-900714-001.
 */
export class TwoDimensionalCellsValueChangePage extends TwoDimensionalCellValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Сценарий AA-900716-001: в ECU Editor чернового профиля выбирается мапа с 2D-графиком, в таблице
   * выбираются три первые ячейки и их значения меняются; новые значения видны в таблице, точки этих
   * ячеек на графике стоят на высоте новых значений по шкале мапы.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCellsValueChange({
    cellsValueChangePage: page,
    expectedResult,
  }: CellsValueChangeFixtures): Promise<void> {
    const { cells, delta, expected } = data;
    const { map } = chartData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));

    // Шаг 2: выбрать мапу с 2D-графиком в левой секции; запомнить исходные значения и точки.
    await page.selectCaseMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkElementCount(page.chartPoints, map.pointsCount);
    await page.checkElementCount(page.valueCells, map.pointsCount);
    const scale = await page.readMapScale();
    const height = await page.readChartHeight();
    const range = scale.max - scale.min;
    const targets = [];
    for (const index of cells) {
      const initial = scale.values.at(index) ?? Number.NaN;
      const newValue = initial + delta;
      const initialText = ((await page.getValueCell(index).textContent()) ?? '').trim();
      const newText = newValue.toFixed(scale.precion);
      // Без отличия исходного текста ячейки от нового проверка 4.1 прошла бы без изменения.
      await page.checkEqual(initialText !== newText, true, `исходное значение ячейки ${index}`);
      targets.push({ index, newValue, newText, initialCy: (await page.readChartPoint(index)).cy });
    }

    // Шаг 3: выбрать три первые ячейки таблицы.
    await page.selectCellRange(cells);
    await page.checkElementCount(page.selectedCells, cells.length);
    for (const index of cells)
      await page.checkClass(page.getValueCell(index), /\bsheet-map-cell-selected\b/);

    // Шаг 4: изменить их значения.
    const response = await page.submitAdjustValue(data.adjustInput);
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);

    // Стенд хранит значение с шагом квантования: допуск — полшага точности мапы.
    const tolerance = (height * 0.5 * 10 ** -scale.precion) / range;
    for (const { index, newValue, newText, initialCy } of targets) {
      // 4.1 — таблица: ячейка показывает новое значение.
      await page.checkText(
        page.getValueCell(index),
        formatExactText(newText),
        expected.valuesChanged,
      );

      // 4.1 — график: точка ячейки сместилась и стоит на высоте нового значения по шкале мапы.
      const point = page.chartPoints.nth(index);
      await page.checkAttribute(point, 'cy', initialCy, { not: true }, expected.valuesChanged);
      const expectedCy = (height * (scale.max - newValue)) / range;
      const actualCy = Number((await page.readChartPoint(index)).cy);
      await page.checkBelow(
        Math.abs(actualCy - expectedCy),
        tolerance,
        `отклонение высоты точки ${index} от значения ${newText} (ожидается cy≈${expectedCy})`,
        expected.valuesChanged,
      );
    }
    await page.checkElementCount(page.chartPoints, map.pointsCount, expectedResult);
  }
}
