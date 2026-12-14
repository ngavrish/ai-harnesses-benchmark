import { ProfileFolderMoveWithContentPage } from '../pages/ProfileFolderMoveWithContentPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_MOVE_WITH_CONTENT } from './profileFolderMoveWithContent.w6.js';

/**
 * Фикстура кейса AA-900549-001: вход техником A, свои папки "Folder with content" (с "Nested folder" и профилями
 * "pub 3"/"pub 4") и "Target folder" с меткой прогона до теста; закрытие окна "MOVE 1 ITEM TO",
 * удаление своих папок (с содержимым) и неопубликованных копий после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderMoveWithContentPage }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_MOVE_WITH_CONTENT.testTimeoutMs);
    PROFILE_FOLDER_MOVE_WITH_CONTENT.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new ProfileFolderMoveWithContentPage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareFolderWithContent();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeMoveModalIfOpen(),
        () => folderPage.deleteCaseData(),
      ]);
    }
  },
});
