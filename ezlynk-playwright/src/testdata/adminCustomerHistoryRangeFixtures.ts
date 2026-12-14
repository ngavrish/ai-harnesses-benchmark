import { AdminCustomerHistoryRangePage } from '../pages/AdminCustomerHistoryRangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CUSTOMER_HISTORY_RANGE as data } from './adminCustomerHistoryRange.js';

/**
 * Фикстура кейса AA-901248-001: до теста (Preconditions) входит администратором и открывает
 * "Balance history report" кастомера {{TECH_B_EMAIL}} с записью исходного интервала; после теста
 * (Cleanup) возвращает исходный интервал.
 */
export const test = defineTest.extend<{
  adminCustomerHistoryRangePage: AdminCustomerHistoryRangePage;
}>({
  /**
   * Готовит отчёт кастомера и выполняет Cleanup после теста.
   * @param fixtures — Страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  adminCustomerHistoryRangePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const admin = new AdminCustomerHistoryRangePage(page, data.readEnv('TECH_B_EMAIL'));
    try {
      await admin.prepareRangeCase();
      await use(admin);
    } finally {
      await admin.cleanRangeCase();
    }
  },
});
