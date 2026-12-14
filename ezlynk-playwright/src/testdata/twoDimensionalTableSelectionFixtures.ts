import { TwoDimensionalTableSelectionPage } from '../pages/TwoDimensionalTableSelectionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TWO_DIMENSIONAL_CHART_SELECTION } from './twoDimensionalChartSelection.js';

/**
 * Фикстура кейса AA-900714-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor без сохранения изменений и удаление чернового профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ tableSelectionPage: TwoDimensionalTableSelectionPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  tableSelectionPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(TWO_DIMENSIONAL_CHART_SELECTION.testTimeoutMs);
    const tableSelectionPage = new TwoDimensionalTableSelectionPage(page);
    let prepareError: unknown;
    try {
      await tableSelectionPage.prepareCase();
      await use(tableSelectionPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => tableSelectionPage.cleanUpCase(),
      ]);
    }
  },
});
