import { ProfileFolderRenameDuplicatePage } from '../pages/ProfileFolderRenameDuplicatePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900554-001: вход техником A и папки "AA-900554 old" и "AA-900554 existing" (с меткой прогона)
 * в корне Cal ID до теста; закрытие окна "RENAME FOLDER" без сохранения и удаление своих папок по id после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderRenameDuplicatePage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderRenameDuplicatePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareDuplicateFolders();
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
