import { FirstLoginOnboardingPage } from '../pages/FirstLoginOnboardingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FIRST_LOGIN_ONBOARDING as data } from './firstLoginOnboarding.js';

/**
 * Фикстура кейса AA-900013-001: Preconditions — логин кейса зарегистрирован и подтверждён в отдельном
 * профиле браузера, в профиле теста открыта "LOG IN TO EZ LYNK"; Cleanup — "Log out" и удаление писем.
 */
export const test = defineTest.extend<{ firstLoginOnboardingPage: FirstLoginOnboardingPage }>({
  /**
   * Готовит страницу входа и после теста выходит из аккаунта.
   * @param fixtures — Браузер и чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут с регистрацией и письмом).
   */
  firstLoginOnboardingPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginPage = new FirstLoginOnboardingPage(page);
    try {
      await loginPage.prepareCase(browser, testInfo.repeatEachIndex + testInfo.retry * 100);
      await use(loginPage);
    } finally {
      await loginPage.cleanUpCase();
    }
  },
});
