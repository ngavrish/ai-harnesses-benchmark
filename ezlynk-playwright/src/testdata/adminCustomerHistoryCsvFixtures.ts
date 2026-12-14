import { AdminCustomerHistoryCsvPage } from '../pages/AdminCustomerHistoryCsvPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CUSTOMER_HISTORY_CSV as data } from './adminCustomerHistoryCsv.js';
import { ADMIN_CUSTOMER_HISTORY_RANGE as range } from './adminCustomerHistoryRange.js';

/**
 * Фикстура кейса AA-901249-001: до теста (Preconditions) входит администратором и открывает
 * "Balance history report" кастомера {{TECH_B_EMAIL}}; после теста (Cleanup) удаляет скачанный файл.
 */
export const test = defineTest.extend<{
  adminCustomerHistoryCsvPage: AdminCustomerHistoryCsvPage;
}>({
  /**
   * Готовит отчёт кастомера и выполняет Cleanup после теста.
   * @param fixtures — Страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  adminCustomerHistoryCsvPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const admin = new AdminCustomerHistoryCsvPage(page, range.readEnv('TECH_B_EMAIL'));
    try {
      await admin.prepareRangeCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
