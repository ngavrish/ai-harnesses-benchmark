import { EcuProfileAutoShareFolderOnPage } from '../pages/EcuProfileAutoShareFolderOnPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_ON as data } from './ecuProfileAutoShareFolderOn.w5-1.js';

/**
 * Фикстура кейса AA-900287-001: вход техником A, папка кейса с подпапкой (статус "OFF") в корне Cal ID и открытое
 * окно "Auto Share Folder" до теста; закрытие окна и удаление папки после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  autoShareFolderOnPage: EcuProfileAutoShareFolderOnPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  autoShareFolderOnPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const autoShareFolderOnPage = new EcuProfileAutoShareFolderOnPage(page);
    let prepareError: unknown;
    try {
      await autoShareFolderOnPage.prepareAutoShareFolderOn();
      await use(autoShareFolderOnPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareFolderOnPage.cleanUpAutoShareFolderOn(),
      ]);
    }
  },
});
