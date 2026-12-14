import { AdminCustomerBalanceHistoryPage } from '../pages/AdminCustomerBalanceHistoryPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CUSTOMER_BALANCE_HISTORY as data } from './adminCustomerBalanceHistory.js';

/**
 * Фикстура кейса AA-901247-001: до теста (Preconditions) входит администратором, открывает
 * "Users Credit Balance", находит кастомера {{TECH_B_EMAIL}}, начисляет 1 и списывает 1 кредит;
 * после теста (Cleanup) возвращает баланс, если списание не сохранилось.
 */
export const test = defineTest.extend<{
  adminCustomerBalanceHistoryPage: AdminCustomerBalanceHistoryPage;
}>({
  /**
   * Готовит строку кастомера с транзакциями +1 и -1 и выполняет Cleanup после теста.
   * @param fixtures — Страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  adminCustomerBalanceHistoryPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const admin = new AdminCustomerBalanceHistoryPage(page, data.readEnv('TECH_B_EMAIL'));
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
