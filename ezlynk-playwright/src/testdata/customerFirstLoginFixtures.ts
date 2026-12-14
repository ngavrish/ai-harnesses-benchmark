import { CustomerFirstLoginPage } from '../pages/CustomerFirstLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CUSTOMER_FIRST_LOGIN as data } from './customerFirstLogin.js';

/**
 * Фикстура кейса AA-900050-004: до теста (Preconditions) открывает "LOG IN TO EZ LYNK" в новом профиле
 * браузера; после теста (Cleanup) выходит из аккаунта и очищает cookie.
 */
export const test = defineTest.extend<{
  customerFirstLoginPage: CustomerFirstLoginPage;
}>({
  /**
   * Готовит страницу входа кастомера кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на вход и загрузку страниц.
   */
  customerFirstLoginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const customerPage = new CustomerFirstLoginPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await customerPage.prepareCase();
      await use(customerPage);
    } finally {
      await customerPage.cleanUpCase();
    }
  },
});
