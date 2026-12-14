import { SharedWithMeBreadcrumbsPage } from '../pages/SharedWithMeBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900842-001: вход техником B, "Sharing To Techs" из бокового меню, вкладка "SHARED WITH ME"
 * и чтение записи техника A из списка. Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  sharedWithMeBreadcrumbsPage: SharedWithMeBreadcrumbsPage;
}>({
  /**
   * Готовит вкладку "SHARED WITH ME" техника B и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedWithMeBreadcrumbsPage: async ({ page }, use) => {
    const sharedWithMeBreadcrumbsPage = new SharedWithMeBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await sharedWithMeBreadcrumbsPage.prepareCase();
      await sharedWithMeBreadcrumbsPage.openSharingToTechs();
      await sharedWithMeBreadcrumbsPage.openSharedWithMeList();
      await use(sharedWithMeBreadcrumbsPage);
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
