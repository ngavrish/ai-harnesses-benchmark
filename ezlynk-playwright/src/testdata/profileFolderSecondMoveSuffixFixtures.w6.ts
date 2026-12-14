import { ProfileFolderSecondMoveSuffixPage } from '../pages/ProfileFolderSecondMoveSuffixPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_SECOND_MOVE_SUFFIX } from './profileFolderSecondMoveSuffix.w6.js';

/**
 * Фикстура кейса AA-900551-001: вход техником A, папки "AA-900551 target", "AA-900551 source 1",
 * "AA-900551 source 2" в корне Cal ID и "AA-900551" в каждой из них (с меткой прогона), перенос
 * "AA-900551" из source 1 в target до теста; закрытие окна "MOVE 1 ITEM TO" и удаление своих папок после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderSecondMoveSuffixPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_SECOND_MOVE_SUFFIX.testTimeoutMs);
    const folderPage = new ProfileFolderSecondMoveSuffixPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareSecondMoveFolders();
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
