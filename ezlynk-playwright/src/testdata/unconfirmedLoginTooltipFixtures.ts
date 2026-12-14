import { UnconfirmedLoginTooltipPage } from '../pages/UnconfirmedLoginTooltipPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { UNCONFIRMED_LOGIN_TOOLTIP as data } from './unconfirmedLoginTooltip.js';

/**
 * Фикстура кейса AA-900013-002: Preconditions — неподтверждённый аккаунт прогона
 * (регистрация на "Create a login" без подтверждения) и открытая без авторизации страница
 * "LOG IN TO EZ LYNK". Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{ unconfirmedLoginTooltipPage: UnconfirmedLoginTooltipPage }>(
  {
    /**
     * Готовит неподтверждённый аккаунт и страницу входа.
     * @param fixtures — Браузер, браузерная страница и HTTP-контекст теста.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки текущего теста (тайм-аут с подготовительной регистрацией).
     */
    unconfirmedLoginTooltipPage: async ({ browser, page, request }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const loginPage = new UnconfirmedLoginTooltipPage(page, request);
      await loginPage.prepareCase(browser);
      await use(loginPage);
    },
  },
);
