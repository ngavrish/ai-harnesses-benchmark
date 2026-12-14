import { LoginBlockPage } from '../pages/LoginBlockPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { LOGIN_BLOCK as data } from './loginBlock.js';

/**
 * Фикстура кейса AA-900023-001: Preconditions — подтверждённый логин кейса с аккаунтом техника
 * и гостевым флит-менеджером (готовится в отдельном профиле браузера) и открытая страница
 * "LOG IN TO EZ LYNK"; Cleanup — "Unblock login" из последнего письма, выход TECH_A и удаление писем.
 */
export const test = defineTest.extend<{ loginBlockPage: LoginBlockPage }>({
  /**
   * Готовит логин кейса и страницу входа, после теста разблокирует логин и убирает письма.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  loginBlockPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginPage = new LoginBlockPage(page, request, browser);
    try {
      await loginPage.prepareCase();
      await use(loginPage);
    } finally {
      await loginPage.cleanUp();
    }
  },
});
