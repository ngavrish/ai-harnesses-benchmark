import { ProfileFolderRenameOtherParentPage } from '../pages/ProfileFolderRenameOtherParentPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900555-001: вход техником A, папки "AA-900555 old", "AA-900555 other parent" и вложенная
 * "AA-900555 same" (с меткой прогона) до теста; закрытие окна "RENAME FOLDER" и удаление своих корневых папок по id после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderRenameOtherParentPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderRenameOtherParentPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareOtherParentFolders();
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
