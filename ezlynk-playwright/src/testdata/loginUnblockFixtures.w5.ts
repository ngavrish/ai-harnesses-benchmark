import { LoginUnblockPage } from '../pages/LoginUnblockPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { LOGIN_UNBLOCK as data } from './loginUnblock.w5.js';

/**
 * Фикстура кейса AA-900025-001: Preconditions — подтверждённый техник кейса выбрал портал техника
 * в браузере теста, вышел и заблокирован десятью неверными паролями; Cleanup — выход из аккаунта
 * и удаление писем о блокировке и подтверждения.
 */
export const test = defineTest.extend<{ loginUnblockPage: LoginUnblockPage }>({
  /**
   * Готовит заблокированный логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  loginUnblockPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const unblockPage = new LoginUnblockPage(page, request);
    try {
      await unblockPage.prepareUnblockCase(browser);
      await use(unblockPage);
    } finally {
      await unblockPage.cleanUpUnblockCase();
    }
  },
});
