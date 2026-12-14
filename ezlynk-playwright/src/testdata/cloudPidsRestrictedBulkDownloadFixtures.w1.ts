import { CloudPidsRestrictedBulkDownloadPage } from '../pages/CloudPidsRestrictedBulkDownloadPage.w1.js';
import { test as defineTest } from '../uiFixtures.w1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_BULK_DOWNLOAD as data } from './cloudPidsRestrictedBulkDownload.w1.js';

/**
 * Фикстуры кейса AA-901303-001.
 * Preconditions: вход администратором, три Restricted-конфигурации кейса, вкладка "RESTRICTED".
 * Cleanup: закрыть окно "REQUEST COMPLETE", снять отметки, удалить скачанный архив.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedBulkDownloadPage: CloudPidsRestrictedBulkDownloadPage;
}>({
  /**
   * Готовит данные кейса, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedBulkDownloadPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedBulkDownloadPage(page, data.baseUrl);
    let failure: unknown;
    try {
      await restrictedPage.prepareCase();
      await use(restrictedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => restrictedPage.cleanCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
