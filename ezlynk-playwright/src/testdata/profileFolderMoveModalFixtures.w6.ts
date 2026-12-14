import { ProfileFolderMoveModalPage } from '../pages/ProfileFolderMoveModalPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900546-001: вход техником A и папки "AA-900546 source" / "AA-900546 target" (с меткой
 * прогона) в корне Cal ID до теста; закрытие окна "MOVE 1 ITEM TO" и удаление своих папок по id после теста.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderMoveModalPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderMoveModalPage(page);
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
        () => folderPage.deleteOwnFolders(),
      ]);
    }
  },
});
