import { ProfileFolderBreadcrumbsPage } from '../pages/ProfileFolderBreadcrumbsPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900313-001: вход техником A и папки "AA-900313 public folder" / "AA-900313 draft folder"
 * до теста; удаление папок через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderBreadcrumbsPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareCaseFolders();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.deleteCaseFolders(),
      ]);
    }
  },
});
