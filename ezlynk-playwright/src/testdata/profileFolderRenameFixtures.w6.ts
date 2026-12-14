import { ProfileFolderRenamePage } from '../pages/ProfileFolderRenamePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900553-001: вход техником A и папка "AA-900553 old" (с меткой прогона) в корне Cal ID
 * до теста; закрытие окна "RENAME FOLDER" и удаление своей папки по id (под любым именем) после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderRenamePage }>({
  /**
   * Готовит папку кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderRenamePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareRenameFolder();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeRenameModalIfOpen(),
        () => folderPage.deleteOwnFolders(),
      ]);
    }
  },
});
