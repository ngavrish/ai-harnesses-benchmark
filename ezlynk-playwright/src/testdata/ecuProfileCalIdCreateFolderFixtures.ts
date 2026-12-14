import { EcuProfileCalIdCreateFolderPage } from '../pages/EcuProfileCalIdCreateFolderPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAL_ID_CREATE_FOLDER } from './ecuProfileCalIdCreateFolder.js';

/**
 * Фикстура кейса AA-900272-001: вход техником A и первая папка Cal ID вкладки PUBLIC без папки кейса
 * до теста; удаление папки "AA-900272-folder" этого варианта после теста.
 */
export const test = defineTest.extend<{ createFolderPage: EcuProfileCalIdCreateFolderPage }>({
  /**
   * Готовит страницу первой папки Cal ID и выполняет Cleanup даже при ошибке подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  createFolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAL_ID_CREATE_FOLDER.testTimeoutMs);
    const createFolderPage = new EcuProfileCalIdCreateFolderPage(page);
    let prepareError: unknown;
    try {
      await createFolderPage.prepareCase();
      await use(createFolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => createFolderPage.cleanUp(),
      ]);
    }
  },
});
