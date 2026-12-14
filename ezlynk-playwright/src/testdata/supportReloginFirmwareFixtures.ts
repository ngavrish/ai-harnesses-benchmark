import { AdminLoginFirmwarePage } from '../pages/AdminLoginFirmwarePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { SUPPORT_RELOGIN_FIRMWARE as data } from './supportReloginFirmware.js';

/**
 * Фикстура кейса AA-900018-004: Preconditions — открыта "LOG IN TO EZ LYNK", в этом профиле браузера
 * сотрудник поддержки ранее вошёл и вышел кнопкой выхода; Cleanup — выход из аккаунта сотрудника поддержки.
 */
export const test = defineTest.extend<{ adminLoginFirmwarePage: AdminLoginFirmwarePage }>({
  /**
   * Готовит страницу входа с историей входа сотрудника поддержки и после теста выходит из его аккаунта.
   * @param fixtures — Чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут).
   */
  adminLoginFirmwarePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const supportPage = new AdminLoginFirmwarePage(page, data);
    try {
      await supportPage.openLoginPage();
      await supportPage.logInAndOutBeforeCase();
      await use(supportPage);
    } finally {
      await supportPage.logOutAdmin();
    }
  },
});
