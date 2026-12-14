import { AdminEmployeeMenuPage } from '../pages/AdminEmployeeMenuPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';

/**
 * Фикстура кейса AA-901353-001: вход эмплои администратора и стартовая страница "Firmware Versions" до теста.
 * Данные кейс не меняет — Cleanup не требуется; браузерный контекст закрывает Playwright.
 */
export const test = defineTest.extend<{ adminEmployeeMenuPage: AdminEmployeeMenuPage }>({
  /**
   * Готовит страницу эмплои администратора после входа.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  adminEmployeeMenuPage: async ({ page }, use) => {
    const adminEmployeeMenuPage = new AdminEmployeeMenuPage(page);
    await adminEmployeeMenuPage.prepareCase();
    await use(adminEmployeeMenuPage);
  },
});
