import { CloudPidsRestrictedDownloadDeletePage } from '../pages/CloudPidsRestrictedDownloadDeletePage.w4.js';
import { test as defineTest } from '../uiFixtures.w4.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_DOWNLOAD_DELETE as data } from './cloudPidsRestrictedDownloadDelete.w4.js';

/**
 * Фикстуры кейса AA-901304-001.
 * Preconditions: вход администратором, конфигурация кейса и другие конфигурации, вкладка "RESTRICTED".
 * Cleanup: удаление скачанного файла и (если тест не дошёл до шага 3) конфигурации кейса.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedDownloadDeletePage: CloudPidsRestrictedDownloadDeletePage;
}>({
  /**
   * Готовит вкладку RESTRICTED, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedDownloadDeletePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsRestrictedDownloadDeletePage(page);
    let failure: unknown;
    try {
      await casePage.prepareCase();
      await use(casePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => casePage.deleteDownloadedFile(),
        () => casePage.deleteCaseConfiguration(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
