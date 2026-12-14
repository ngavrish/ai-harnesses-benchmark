import { LoginInfoEmailReadOnlyPage } from '../pages/LoginInfoEmailReadOnlyPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';

/**
 * Фикстура кейса AA-900783-001: вход техником A и открытие "Login Information" до теста.
 * Данные не изменяются, поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ loginInfoEmailPage: LoginInfoEmailReadOnlyPage }>({
  /**
   * Готовит страницу "Login Information" техника A.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  loginInfoEmailPage: async ({ page }, use) => {
    const loginInfoEmailPage = new LoginInfoEmailReadOnlyPage(page);
    await loginInfoEmailPage.prepareCase();
    await use(loginInfoEmailPage);
  },
});
