import { BalanceHistoryCsvPage } from '../pages/BalanceHistoryCsvPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BALANCE_HISTORY_CSV as data } from './balanceHistoryCsv.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901049-001: вход техником A и экран "Balance History" до теста,
 * Cleanup после теста — удалить файл, скачанный в этом кейсе.
 */
export const test = defineTest.extend<{ balanceHistoryCsvPage: BalanceHistoryCsvPage }>({
  /**
   * Готовит экран "Balance History", после теста удаляет скачанный файл и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  balanceHistoryCsvPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const balanceHistoryCsvPage = new BalanceHistoryCsvPage(page);
    let prepareError: unknown;
    try {
      await balanceHistoryCsvPage.prepareCase();
      await use(balanceHistoryCsvPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => balanceHistoryCsvPage.clearDownloadedFiles(),
      ]);
    }
  },
});
