import { EcuProfileAutoShareFolderOnPage } from '../pages/EcuProfileAutoShareFolderOnPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL } from './ecuProfileAutoShareFolderModal.js';

/**
 * Фикстура кейса AA-900287-001: вход техником A, папка и подпапка кейса с выключенной автошарой в
 * первой папке Cal ID вкладки PUBLIC, открытое окно "Auto Share Folder"; после теста — закрытие окна
 * без сохранения и удаление папки этого прогона через 3dot → "Delete".
 */
export const test = defineTest.extend<{
  autoShareFolderOnPage: EcuProfileAutoShareFolderOnPage;
}>({
  /**
   * Готовит страницу папки Cal ID и выполняет Cleanup даже при ошибке подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  autoShareFolderOnPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL.testTimeoutMs);
    const autoShareFolderOnPage = new EcuProfileAutoShareFolderOnPage(page);
    let prepareError: unknown;
    try {
      await autoShareFolderOnPage.prepareCase();
      await use(autoShareFolderOnPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareFolderOnPage.cleanUp(),
      ]);
    }
  },
});
