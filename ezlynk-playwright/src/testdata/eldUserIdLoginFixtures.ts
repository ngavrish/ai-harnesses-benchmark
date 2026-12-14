import { EldUserIdLoginPage } from '../pages/EldUserIdLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FIRST_LOGIN_ONBOARDING as baseData } from './firstLoginOnboarding.js';

/**
 * Фикстура кейса AA-900014-001: Preconditions — записанный в ELD ELD User ID, логин кейса
 * зарегистрирован и подтверждён в отдельном профиле браузера, в профиле теста открыта
 * "LOG IN TO EZ LYNK"; Cleanup — "Log out" и удаление писем.
 */
export const test = defineTest.extend<{ eldUserIdLoginPage: EldUserIdLoginPage }>({
  /**
   * Готовит страницу входа и после теста выходит из аккаунта.
   * @param fixtures — Браузер и чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут с регистрацией и письмом).
   */
  eldUserIdLoginPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(baseData.testTimeoutMs);
    const loginPage = new EldUserIdLoginPage(page);
    try {
      await loginPage.prepareCase(browser, testInfo.repeatEachIndex + testInfo.retry * 100);
      await use(loginPage);
    } finally {
      await loginPage.cleanUpCase();
    }
  },
});
