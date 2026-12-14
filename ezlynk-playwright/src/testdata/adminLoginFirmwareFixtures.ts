import { AdminLoginFirmwarePage } from '../pages/AdminLoginFirmwarePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_LOGIN_FIRMWARE as data } from './adminLoginFirmware.js';

/**
 * Фикстура кейса AA-900018-001: Preconditions — новый профиль браузера, открыта "LOG IN TO EZ LYNK";
 * Cleanup — выход из аккаунта администратора.
 */
export const test = defineTest.extend<{ adminLoginFirmwarePage: AdminLoginFirmwarePage }>({
  /**
   * Готовит страницу входа и после теста выходит из аккаунта администратора.
   * @param fixtures — Чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут).
   */
  adminLoginFirmwarePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const adminPage = new AdminLoginFirmwarePage(page);
    try {
      await adminPage.openLoginPage();
      await use(adminPage);
    } finally {
      await adminPage.logOutAdmin();
    }
  },
});
