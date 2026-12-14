import { SharedByMeBreadcrumbsPage } from '../pages/SharedByMeBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900838-001: вход техником A, "Sharing To Techs" из бокового меню, вкладка "SHARED BY ME"
 * и чтение записи техника B из списка. Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  sharedByMeBreadcrumbsPage: SharedByMeBreadcrumbsPage;
}>({
  /**
   * Готовит вкладку "SHARED BY ME" техника A и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedByMeBreadcrumbsPage: async ({ page }, use) => {
    const sharedByMeBreadcrumbsPage = new SharedByMeBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await sharedByMeBreadcrumbsPage.prepareCase();
      await sharedByMeBreadcrumbsPage.openSharingToTechsWithList();
      await sharedByMeBreadcrumbsPage.openSharedByMeTab();
      await use(sharedByMeBreadcrumbsPage);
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
