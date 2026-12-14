import { TwoDimensionalCellValueChangePage } from '../pages/TwoDimensionalCellValueChangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TWO_DIMENSIONAL_CHART_SELECTION } from './twoDimensionalChartSelection.js';

/**
 * Фикстура кейса AA-900715-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor и удаление чернового профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ cellValueChangePage: TwoDimensionalCellValueChangePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  cellValueChangePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(TWO_DIMENSIONAL_CHART_SELECTION.testTimeoutMs);
    const cellValueChangePage = new TwoDimensionalCellValueChangePage(page);
    let prepareError: unknown;
    try {
      await cellValueChangePage.prepareCase();
      await use(cellValueChangePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => cellValueChangePage.cleanUpCase(),
      ]);
    }
  },
});
