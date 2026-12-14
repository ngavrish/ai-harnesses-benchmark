import { ProfileFolderCreationPage } from '../pages/ProfileFolderCreationPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900464-001: вход техником A и подпапка "AA-900464 parent" в корне Cal ID до теста;
 * удаление папок "AA-900464 unique" и "AA-900464 parent" (с вложенной) после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderCreationPage }>({
  /**
   * Готовит корневую папку Cal ID с подпапкой кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderCreationPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareParentFolder();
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
