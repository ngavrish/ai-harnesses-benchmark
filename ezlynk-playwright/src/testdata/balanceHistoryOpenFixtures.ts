import { BalanceHistoryOpenPage } from '../pages/BalanceHistoryOpenPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BALANCE_HISTORY_OPEN as data } from './balanceHistoryOpen.js';

/**
 * Фикстура кейса AA-901045-001: вход техником A до теста; Cleanup не требуется — тест ничего не создаёт.
 */
export const test = defineTest.extend<{ balanceHistoryOpenPage: BalanceHistoryOpenPage }>({
  /**
   * Готовит портал техника A на стартовой странице "Customers".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  balanceHistoryOpenPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const balanceHistoryOpenPage = new BalanceHistoryOpenPage(page);
    await balanceHistoryOpenPage.prepareCase();
    await use(balanceHistoryOpenPage);
  },
});
