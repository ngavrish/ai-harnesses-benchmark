import { EcuProfileAutoShareFolderModalPage } from '../pages/EcuProfileAutoShareFolderModalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL } from './ecuProfileAutoShareFolderModal.js';

/**
 * Фикстура кейса AA-900286-001: вход техником A, папка кейса со статусом "OFF" в первой папке Cal ID
 * вкладки PUBLIC; после теста — закрытие окна без сохранения и удаление папки этого прогона.
 */
export const test = defineTest.extend<{
  autoShareFolderModalPage: EcuProfileAutoShareFolderModalPage;
}>({
  /**
   * Готовит страницу папки Cal ID и выполняет Cleanup даже при ошибке подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  autoShareFolderModalPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_AUTO_SHARE_FOLDER_MODAL.testTimeoutMs);
    const autoShareFolderModalPage = new EcuProfileAutoShareFolderModalPage(page);
    let prepareError: unknown;
    try {
      await autoShareFolderModalPage.prepareCase();
      await use(autoShareFolderModalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareFolderModalPage.cleanUp(),
      ]);
    }
  },
});
