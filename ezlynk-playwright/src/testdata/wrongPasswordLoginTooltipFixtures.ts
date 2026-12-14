import { WrongPasswordLoginTooltipPage } from '../pages/WrongPasswordLoginTooltipPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { WRONG_PASSWORD_LOGIN_TOOLTIP as data } from './wrongPasswordLoginTooltip.js';

/**
 * Фикстура кейса AA-900013-004: Preconditions — логин прогона зарегистрирован и подтверждён
 * в отдельном профиле браузера, в профиле теста открыта "LOG IN TO EZ LYNK" без авторизации;
 * Cleanup — удаление писем подтверждения (вход не выполняется).
 */
export const test = defineTest.extend<{
  wrongPasswordLoginTooltipPage: WrongPasswordLoginTooltipPage;
}>({
  /**
   * Готовит подтверждённый логин и страницу входа, после теста убирает письма.
   * @param fixtures — Браузер и чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с регистрацией и письмом).
   */
  wrongPasswordLoginTooltipPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginPage = new WrongPasswordLoginTooltipPage(
      page,
      testInfo.repeatEachIndex + testInfo.retry * 100,
    );
    try {
      await loginPage.prepareCase(browser);
      await use(loginPage);
    } finally {
      // Cleanup: вход не выполнялся; из ящика удаляются письма подтверждения логина кейса.
      await loginPage.registration?.deleteConfirmMails();
    }
  },
});
