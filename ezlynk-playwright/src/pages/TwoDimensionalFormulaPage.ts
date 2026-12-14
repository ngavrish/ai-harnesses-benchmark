import { TWO_DIMENSIONAL_CHART_SELECTION as chartData } from '../testdata/twoDimensionalChartSelection.js';
import { TWO_DIMENSIONAL_FORMULA as data } from '../testdata/twoDimensionalFormula.js';
import { TwoDimensionalCellsValueChangePage } from './TwoDimensionalCellsValueChangePage.js';

type FormulaFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalFormulaFixtures.js').test>[2]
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
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", применение
 * формулы к выбранным ячейкам и её результат в таблице и на графике; подготовка и уборка кейса
 * AA-900717-001. Черновой профиль, выбор ячеек протяжкой и поле "Adjust" — как в AA-900716-001.
 */
export class TwoDimensionalFormulaPage extends TwoDimensionalCellsValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Сценарий AA-900717-001: в ECU Editor чернового профиля выбирается мапа с 2D-графиком, в таблице
   * выбираются ячейки и к ним применяется формула "*1.2"; каждая ячейка показывает исходное значение,
   * умноженное на 1.2, точка каждой ячейки на графике стоит на высоте этого значения по шкале мапы.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkFormulaApplied({
    formulaPage: page,
    expectedResult,
  }: FormulaFixtures): Promise<void> {
    const { cells, factor, expected } = data;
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
      const initialText = ((await page.getValueCell(index).textContent()) ?? '').trim();
      // Редактор применяет формулу к показанному значению ячейки.
      const newValue = Number(initialText) * factor;
      const newText = newValue.toFixed(scale.precion);
      // Без отличия исходного текста ячейки от результата формулы проверка 3.1 прошла бы без изменения.
      await page.checkEqual(initialText !== newText, true, `исходное значение ячейки ${index}`);
      targets.push({ index, newValue, newText, initialCy: (await page.readChartPoint(index)).cy });
    }

    // Шаг 3: выбрать ячейки и применить формулу.
    await page.selectCellRange(cells);
    await page.checkElementCount(page.selectedCells, cells.length);
    for (const index of cells)
      await page.checkClass(page.getValueCell(index), /\bsheet-map-cell-selected\b/);
    const response = await page.submitAdjustValue(data.formula);

    // 3.1 — формула применена: стенд принял сохранение мапы.
    await page.checkEqual(
      response.ok(),
      true,
      `сохранение мапы "${map.name}" после формулы ${data.formula}`,
      expected.formulaApplied,
    );

    // Стенд хранит значение с шагом квантования: допуск — полшага точности мапы.
    const tolerance = (height * 0.5 * 10 ** -scale.precion) / range;
    for (const { index, newValue, newText, initialCy } of targets) {
      // 3.1 — таблица: ячейка показывает значение по формуле.
      await page.checkText(
        page.getValueCell(index),
        formatExactText(newText),
        expected.formulaApplied,
      );

      // 3.1 — график: точка ячейки сместилась и стоит на высоте значения по формуле.
      const point = page.chartPoints.nth(index);
      await page.checkAttribute(point, 'cy', initialCy, { not: true }, expected.formulaApplied);
      const expectedCy = (height * (scale.max - newValue)) / range;
      const actualCy = Number((await page.readChartPoint(index)).cy);
      await page.checkBelow(
        Math.abs(actualCy - expectedCy),
        tolerance,
        `отклонение высоты точки ${index} от значения ${newText} (ожидается cy≈${expectedCy})`,
        expected.formulaApplied,
      );
    }
    await page.checkElementCount(page.chartPoints, map.pointsCount, expectedResult);
  }
}
