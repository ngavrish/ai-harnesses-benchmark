import { BalanceHistoryNewRangePage } from '../pages/BalanceHistoryNewRangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BALANCE_HISTORY_OPEN as timing } from './balanceHistoryOpen.js';

/**
 * Фикстура кейса AA-901047-001: до теста (Preconditions) входит техником A и открывает "Balance History";
 * после теста (Cleanup) возвращает недельный диапазон дат и нажимает "Apply".
 */
export const test = defineTest.extend<{ balanceHistoryNewRangePage: BalanceHistoryNewRangePage }>({
  /**
   * Готовит экран "Balance History" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  balanceHistoryNewRangePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(timing.testTimeoutMs);
    const balanceHistoryNewRangePage = new BalanceHistoryNewRangePage(page);
    try {
      await balanceHistoryNewRangePage.prepareCase();
      await use(balanceHistoryNewRangePage);
    } finally {
      await balanceHistoryNewRangePage.restoreDefaultRange();
    }
  },
});
