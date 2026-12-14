import { BalanceHistoryRangePage } from '../pages/BalanceHistoryRangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BALANCE_HISTORY_OPEN as timing } from './balanceHistoryOpen.js';

/**
 * Фикстура кейса AA-901046-001: до теста (Preconditions) входит техником A и открывает "Balance History";
 * после теста (Cleanup) закрывает календарь без изменения диапазона.
 */
export const test = defineTest.extend<{ balanceHistoryRangePage: BalanceHistoryRangePage }>({
  /**
   * Готовит экран "Balance History" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  balanceHistoryRangePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(timing.testTimeoutMs);
    const balanceHistoryRangePage = new BalanceHistoryRangePage(page);
    try {
      await balanceHistoryRangePage.prepareCase();
      await use(balanceHistoryRangePage);
    } finally {
      await balanceHistoryRangePage.closeDatePicker();
    }
  },
});
