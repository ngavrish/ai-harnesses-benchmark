import { ProfileFolderMoveToRootPage } from '../pages/ProfileFolderMoveToRootPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_MOVE_TO_ROOT } from './profileFolderMoveToRoot.w6.js';

/**
 * Фикстура кейса AA-900547-001: вход техником A, папка "AA-900547 parent" в корне Cal ID и в ней
 * "AA-900547 moved" (с меткой прогона) до теста; закрытие окна "MOVE 1 ITEM TO" и удаление своих папок после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderMoveToRootPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_MOVE_TO_ROOT.testTimeoutMs);
    PROFILE_FOLDER_MOVE_TO_ROOT.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new ProfileFolderMoveToRootPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareNestedFolders();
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
