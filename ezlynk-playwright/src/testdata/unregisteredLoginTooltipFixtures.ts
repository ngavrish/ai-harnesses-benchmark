import { UnregisteredLoginTooltipPage } from '../pages/UnregisteredLoginTooltipPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { UNREGISTERED_LOGIN_TOOLTIP as data } from './unregisteredLoginTooltip.js';

/**
 * Фикстура кейса AA-900013-003: Preconditions — незарегистрированный Email прогона и открытая
 * без авторизации страница "LOG IN TO EZ LYNK". Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{
  unregisteredLoginTooltipPage: UnregisteredLoginTooltipPage;
}>({
  /**
   * Проверяет, что Email кейса не зарегистрирован, и открывает страницу входа.
   * @param fixtures — Браузерная страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут).
   */
  unregisteredLoginTooltipPage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginPage = new UnregisteredLoginTooltipPage(page, request);
    await loginPage.prepareCase();
    await use(loginPage);
  },
});
