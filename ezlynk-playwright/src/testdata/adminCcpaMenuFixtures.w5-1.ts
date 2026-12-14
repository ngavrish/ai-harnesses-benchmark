import { AdminCcpaMenuPage } from '../pages/AdminCcpaMenuPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901261-001: вход администратором и раздел "Manage Support Personnel" до теста.
 * Cleanup кейсом не требуется: тест только переходит по меню и читает данные.
 */
export const test = defineTest.extend<{ adminCcpaMenuPage: AdminCcpaMenuPage }>({
  /**
   * Готовит раздел "Manage Support Personnel" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  adminCcpaMenuPage: async ({ page }, use) => {
    const adminCcpaMenuPage = new AdminCcpaMenuPage(page);
    let prepareError: unknown;
    try {
      await adminCcpaMenuPage.prepareCase();
      await use(adminCcpaMenuPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
