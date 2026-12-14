import { AdminUnblockStatusPage } from '../pages/AdminUnblockStatusPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { LOGIN_UNBLOCK as unblock } from './loginUnblock.w5.js';

/**
 * Фикстура кейса AA-900026-001: Preconditions — подтверждённый техник кейса выбрал портал техника
 * в браузере теста, вышел и заблокирован десятью неверными паролями (статус "Blocked" сверяется
 * в отдельном профиле администратора); Cleanup — выход из аккаунта пользователя и удаление писем
 * о блокировке (пользователю и администратору) и подтверждения.
 */
export const test = defineTest.extend<{ adminUnblockStatusPage: AdminUnblockStatusPage }>({
  /**
   * Готовит заблокированный логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  adminUnblockStatusPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(unblock.testTimeoutMs);
    const unblockPage = new AdminUnblockStatusPage(page, request);
    try {
      await unblockPage.prepareUnblockCase(browser);
      await use(unblockPage);
    } finally {
      await unblockPage.cleanUpUnblockCase();
    }
  },
});
