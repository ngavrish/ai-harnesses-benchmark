import { ProfileFolderNthMoveSuffixPage } from '../pages/ProfileFolderNthMoveSuffixPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900552-001: вход техником A, папки "AA-900552 target" и "AA-900552 source 1"–"4"
 * в корне Cal ID и "AA-900552" в каждой из них (с меткой прогона), переносы "AA-900552" из source 1
 * и source 2 в target до теста; закрытие окна "MOVE 1 ITEM TO" и удаление своих папок после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderNthMoveSuffixPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  folderPage: async ({ page }, use) => {
    const folderPage = new ProfileFolderNthMoveSuffixPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareNthMoveFolders();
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
