import { AdminCcpaUserRequestsPage } from '../pages/AdminCcpaUserRequestsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901265-001: user_1 трижды отправляет форму "Do Not Sell My Personal Information",
 * администратор входит и открывает страницу заявок CCPA.
 * Cleanup кейсом не требуется: заявки не изменяются (и удалить их нельзя).
 */
export const test = defineTest.extend<{ adminCcpaUserRequestsPage: AdminCcpaUserRequestsPage }>({
  /**
   * Готовит заявки user_1 и страницу заявок администратора, пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Номер повтора для уникального Email.
   */
  adminCcpaUserRequestsPage: async ({ page }, use, testInfo) => {
    const adminCcpaUserRequestsPage = new AdminCcpaUserRequestsPage(page, testInfo.repeatEachIndex);
    let prepareError: unknown;
    try {
      await adminCcpaUserRequestsPage.prepareCase();
      await use(adminCcpaUserRequestsPage);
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
