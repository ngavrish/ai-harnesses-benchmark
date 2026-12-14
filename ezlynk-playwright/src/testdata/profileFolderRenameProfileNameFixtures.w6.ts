import { ProfileFolderRenameProfileNamePage } from '../pages/ProfileFolderRenameProfileNamePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_MOVE_WITH_CONTENT } from './profileFolderMoveWithContent.w6.js';
import { PROFILE_FOLDER_RENAME_PROFILE_NAME } from './profileFolderRenameProfileName.w6.js';

/**
 * Фикстура кейса AA-900556-001: вход техником A, своя папка "AA-900556 old" и свой профиль "AA-900556 pub 5"
 * в корне Cal ID (с меткой прогона) до теста; закрытие окна "RENAME FOLDER", удаление своих папки и профиля после.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderRenameProfileNamePage }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_MOVE_WITH_CONTENT.testTimeoutMs);
    PROFILE_FOLDER_RENAME_PROFILE_NAME.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new ProfileFolderRenameProfileNamePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareFolderAndProfile();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeRenameModalIfOpen(),
        () => folderPage.deleteCaseData(),
      ]);
    }
  },
});
