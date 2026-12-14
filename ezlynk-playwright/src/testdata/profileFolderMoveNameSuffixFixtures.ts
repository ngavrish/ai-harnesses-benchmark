import { ProfileFolderMoveNameSuffixPage } from '../pages/ProfileFolderMoveNameSuffixPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900550-001: вход техником A, папки "AA-900550 target", "AA-900550 source 1",
 * "AA-900550 source 2" в корне Cal ID и "AA-900550" в каждой из них (с меткой прогона) до теста;
 * закрытие окна "MOVE 1 ITEM TO" и удаление своих папок после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderMoveNameSuffixPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderMoveNameSuffixPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareSameNameFolders();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeMoveModalIfOpen(),
        () => folderPage.deleteCaseFolders(),
      ]);
    }
  },
});
