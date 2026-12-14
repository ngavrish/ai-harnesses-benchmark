import { AdminLoginFirmwarePage } from '../pages/AdminLoginFirmwarePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { SUPPORT_LOGIN_FIRMWARE as data } from './supportLoginFirmware.js';

/**
 * Фикстура кейса AA-900018-002: Preconditions — новый профиль браузера, открыта "LOG IN TO EZ LYNK";
 * Cleanup — выход из аккаунта сотрудника поддержки.
 */
export const test = defineTest.extend<{ adminLoginFirmwarePage: AdminLoginFirmwarePage }>({
  /**
   * Готовит страницу входа для сотрудника поддержки и после теста выходит из его аккаунта.
   * @param fixtures — Чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут).
   */
  adminLoginFirmwarePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const supportPage = new AdminLoginFirmwarePage(page, data);
    try {
      await supportPage.openLoginPage();
      await use(supportPage);
    } finally {
      await supportPage.logOutAdmin();
    }
  },
});
