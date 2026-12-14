import { EcuProfileAutoShareFolderModalPage } from '../pages/EcuProfileAutoShareFolderModalPage.w5.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL as data } from './ecuProfileAutoShareFolderModal.w5.js';

/**
 * Фикстура кейса AA-900286-001: вход техником A и папка кейса со статусом "OFF" в корне Cal ID до теста;
 * закрытие окна "Auto Share Folder" без сохранения и удаление папки после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  autoShareFolderPage: EcuProfileAutoShareFolderModalPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  autoShareFolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const autoShareFolderPage = new EcuProfileAutoShareFolderModalPage(page);
    let prepareError: unknown;
    try {
      await autoShareFolderPage.prepareAutoShareFolder();
      await use(autoShareFolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareFolderPage.cleanUpAutoShareFolder(),
      ]);
    }
  },
});
