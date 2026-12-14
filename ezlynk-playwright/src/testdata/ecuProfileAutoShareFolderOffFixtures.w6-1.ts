import { EcuProfileAutoShareFolderOffPage } from '../pages/EcuProfileAutoShareFolderOffPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_OFF as data } from './ecuProfileAutoShareFolderOff.w6-1.js';

/**
 * Фикстура кейса AA-900288-001: вход техником A, папка кейса ("ON") с подпапкой ("OFF") в корне Cal ID и открытое
 * окно "Auto Share Folder" до теста; закрытие окна и удаление папки после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  autoShareFolderOffPage: EcuProfileAutoShareFolderOffPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  autoShareFolderOffPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const autoShareFolderOffPage = new EcuProfileAutoShareFolderOffPage(page);
    let prepareError: unknown;
    try {
      await autoShareFolderOffPage.prepareAutoShareFolderOff();
      await use(autoShareFolderOffPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareFolderOffPage.cleanUpAutoShareFolderOff(),
      ]);
    }
  },
});
