import { ProfileFolderMoveToSubfolderPage } from '../pages/ProfileFolderMoveToSubfolderPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900548-001: вход техником A, папки "AA-900548 source" и "AA-900548 target" в корне Cal ID
 * и "AA-900548 moved" в source (с меткой прогона) до теста; закрытие окна "MOVE 1 ITEM TO" и удаление своих папок после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderMoveToSubfolderPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderMoveToSubfolderPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareMoveFolders();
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
