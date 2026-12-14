import { LoginUnblockPage } from '../pages/LoginUnblockPage.w7-1.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { LOGIN_UNBLOCK as data } from './loginUnblock.w7.js';

/**
 * Фикстура кейса AA-900025-001: Preconditions — подтверждённый техник кейса выбрал портал техника
 * в браузере теста, вышел и заблокирован десятью неверными паролями; Cleanup — выход из аккаунта
 * и удаление писем о блокировке и подтверждения.
 */
export const test = defineTest.extend<{ loginUnblockPage: LoginUnblockPage }>({
  /**
   * Готовит заблокированный логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  loginUnblockPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const unblockPage = new LoginUnblockPage(page);
    try {
      await unblockPage.prepareUnblockCase(browser);
      await use(unblockPage);
    } finally {
      await unblockPage.cleanUpUnblockCase();
    }
  },
});
