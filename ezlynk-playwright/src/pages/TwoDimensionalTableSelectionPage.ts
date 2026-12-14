import { TWO_DIMENSIONAL_CHART_SELECTION as chartData } from '../testdata/twoDimensionalChartSelection.js';
import { TWO_DIMENSIONAL_TABLE_SELECTION as data } from '../testdata/twoDimensionalTableSelection.js';
import { TwoDimensionalChartSelectionPage } from './TwoDimensionalChartSelectionPage.js';

type TableSelectionFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalTableSelectionFixtures.js').test>[2]
>[0];

/**
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", выбор одной
 * ячейки и трёх соседних ячеек в таблице и их выделение на графике; подготовка и уборка кейса
 * AA-900714-001. Черновой профиль, выбор мапы и проверки выделения — как в AA-900713-001.
 */
export class TwoDimensionalTableSelectionPage extends TwoDimensionalChartSelectionPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Сценарий AA-900714-001: в ECU Editor чернового профиля выбирается мапа с 2D-графиком, в таблице
   * выбирается одна ячейка, затем три соседние; ячейки выделены в таблице и точки — на графике.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkTableCellSelection({
    tableSelectionPage: page,
    expectedResult,
  }: TableSelectionFixtures): Promise<void> {
    const { singleCell, adjacentCells, expected } = data;
    const { map } = chartData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, data.copyName);

    // Шаг 2: выбрать мапу с 2D-графиком в левой секции; до шага 3 ничего не выбрано.
    await page.selectCaseMap();
    await page.checkText(page.openedMapName, map.name);
    await page.checkElementCount(page.chartPoints, map.pointsCount);
    await page.checkElementCount(page.valueCells, map.pointsCount);
    await page.checkElementCount(page.selectedChartPoints, 0);
    await page.checkElementCount(page.selectedCells, 0);

    // Шаг 3: выбрать в таблице одну ячейку; 3.1 — ячейка выбрана в таблице и на графике.
    await page.click(page.getValueCell(singleCell));
    await page.checkPointsSelected([singleCell], expected.singleCell);

    // Шаг 4: выбрать в таблице три соседние ячейки; 4.1 — выбраны все три в таблице и на графике.
    await page.selectCellRange(adjacentCells);
    await page.checkPointsSelected(adjacentCells, expected.multiSelect);
    await page.checkElementCount(page.selectedChartPoints, adjacentCells.length, expectedResult);
  }
}
