import { EcuProfileAutoShareFolderOffPage } from '../pages/EcuProfileAutoShareFolderOffPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL } from './ecuProfileAutoShareFolderModal.js';

/**
 * Фикстура кейса AA-900288-001: вход техником A, папка кейса с включённой автошарой и подпапка в ней
 * в первой папке Cal ID вкладки PUBLIC, открытое окно "Auto Share Folder"; после теста — закрытие окна
 * без сохранения и удаление папки этого прогона через 3dot → "Delete".
 */
export const test = defineTest.extend<{
  autoShareFolderOffPage: EcuProfileAutoShareFolderOffPage;
}>({
  /**
   * Готовит страницу папки Cal ID и выполняет Cleanup даже при ошибке подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  autoShareFolderOffPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL.testTimeoutMs);
    const autoShareFolderOffPage = new EcuProfileAutoShareFolderOffPage(page);
    let prepareError: unknown;
    try {
      await autoShareFolderOffPage.prepareCase();
      await use(autoShareFolderOffPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareFolderOffPage.cleanUp(),
      ]);
    }
  },
});
