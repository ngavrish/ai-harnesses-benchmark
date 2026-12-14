import { ProfileFolderMoveNameSuffixPage } from '../pages/ProfileFolderMoveNameSuffixPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_MOVE_NAME_SUFFIX } from './profileFolderMoveNameSuffix.w6.js';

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
   * @param testInfo — Сведения о тесте: подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_MOVE_NAME_SUFFIX.testTimeoutMs);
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
