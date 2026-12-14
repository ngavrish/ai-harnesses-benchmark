import { ProfileFolderDeleteOptionPage } from '../pages/ProfileFolderDeleteOptionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900311-001: вход техником A и папки "AA-900311 public folder" / "AA-900311 draft folder"
 * до теста; закрытие меню 3dot и удаление папок через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderDeleteOptionPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderDeleteOptionPage(page);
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
        () => folderPage.closeMenu(),
        () => folderPage.deleteCaseFolders(),
      ]);
    }
  },
});
