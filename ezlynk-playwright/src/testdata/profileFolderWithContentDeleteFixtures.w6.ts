import { ProfileFolderWithContentDeletePage } from '../pages/ProfileFolderWithContentDeletePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_FOLDER_WITH_CONTENT_DELETE } from './profileFolderWithContentDelete.w6.js';

/**
 * Фикстура кейса AA-900559-001: вход техником A и одноразовая папка "AA-900559" с вложенной папкой и профилем
 * (имена с меткой прогона) в корне Cal ID до теста; после теста — закрытие окна-предупреждения и страховочное
 * удаление своих данных, если сценарий не дошёл до удаления.
 */
export const test = defineTest.extend<{ folderPage: ProfileFolderWithContentDeletePage }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  folderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(PROFILE_FOLDER_WITH_CONTENT_DELETE.testTimeoutMs);
    PROFILE_FOLDER_WITH_CONTENT_DELETE.runLabel.repeat = testInfo.repeatEachIndex;
    const folderPage = new ProfileFolderWithContentDeletePage(page);
    let prepareError: unknown;
    try {
      await folderPage.prepareFolderWithContentForDelete();
      await use(folderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => folderPage.closeWarningModalIfOpen(),
        () => folderPage.deleteRunContentData(),
      ]);
    }
  },
});
