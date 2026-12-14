import { ProfileNestedFolderDeletePage } from '../pages/ProfileNestedFolderDeletePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_NESTED_FOLDER_DELETE } from './profileNestedFolderDelete.w6.js';

/**
 * Фикстура кейса AA-900560-001: вход техником A, папка "AA-900560 parent" с папками "AA-900560" и
 * "AA-900560 sibling" (имена с меткой прогона) до теста; после теста — закрытие окна-предупреждения и
 * удаление по id своей папки parent вместе с содержимым из корня Cal ID.
 */
export const test = defineTest.extend<{ folderPage: ProfileNestedFolderDeletePage }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_NESTED_FOLDER_DELETE.testTimeoutMs);
    PROFILE_NESTED_FOLDER_DELETE.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new ProfileNestedFolderDeletePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareParentWithChildren();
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
