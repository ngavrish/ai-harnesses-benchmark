import { AdminLoginFirmwarePage } from '../pages/AdminLoginFirmwarePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_RELOGIN_FIRMWARE as data } from './adminReloginFirmware.js';

/**
 * Фикстура кейса AA-900018-003: Preconditions — открыта "LOG IN TO EZ LYNK", в этом профиле браузера
 * администратор ранее вошёл и вышел кнопкой выхода; Cleanup — выход из аккаунта администратора.
 */
export const test = defineTest.extend<{ adminLoginFirmwarePage: AdminLoginFirmwarePage }>({
  /**
   * Готовит страницу входа с историей входа администратора и после теста выходит из его аккаунта.
   * @param fixtures — Чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут).
   */
  adminLoginFirmwarePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const adminPage = new AdminLoginFirmwarePage(page, data);
    try {
      await adminPage.openLoginPage();
      await adminPage.logInAndOutBeforeCase();
      await use(adminPage);
    } finally {
      await adminPage.logOutAdmin();
    }
  },
});
