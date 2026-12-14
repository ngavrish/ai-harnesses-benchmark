import { ProfileFolderPageDeletePage } from '../pages/ProfileFolderPageDeletePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_PAGE_DELETE } from './profileFolderPageDelete.w6.js';

/**
 * Фикстура кейса AA-900561-001: вход техником A и одноразовая папка "AA-900561" (с меткой прогона)
 * в корне Cal ID до теста; после теста — закрытие окна-предупреждения и страховочное удаление по id своей
 * папки, если сценарий не дошёл до удаления.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderPageDeletePage }>({
  /**
   * Готовит папку кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_PAGE_DELETE.testTimeoutMs);
    PROFILE_FOLDER_PAGE_DELETE.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new ProfileFolderPageDeletePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareFolder();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeWarningModalIfOpen(),
        () => folderPage.deleteOwnFolders(),
      ]);
    }
  },
});
