import { CalIdShareBreadcrumbsPage } from '../pages/CalIdShareBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900846-001: вход техником A, "Sharing To Techs" из бокового меню, вкладка "SHARED BY ME"
 * и чтение записи техника B из списка. Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  calIdShareBreadcrumbsPage: CalIdShareBreadcrumbsPage;
}>({
  /**
   * Готовит вкладку "SHARED BY ME" техника A и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  calIdShareBreadcrumbsPage: async ({ page }, use) => {
    const calIdShareBreadcrumbsPage = new CalIdShareBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await calIdShareBreadcrumbsPage.prepareCase();
      await calIdShareBreadcrumbsPage.openSharingToTechsWithList();
      await calIdShareBreadcrumbsPage.openSharedByMeTab();
      await use(calIdShareBreadcrumbsPage);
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
