import { SupportLogsDownloadPage } from '../pages/SupportLogsDownloadPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_LOGS_DOWNLOAD as data } from './supportLogsDownload.js';

/**
 * Фикстура кейса AA-901168-001: вход администратором и страница "Mobile and AA Logs" до теста;
 * удаление файлов, скачанных в этом тесте (Cleanup), после теста.
 */
export const test = defineTest.extend<{
  supportLogsDownloadPage: SupportLogsDownloadPage;
}>({
  /**
   * Готовит страницу "Mobile and AA Logs" и после теста удаляет скачанные файлы.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для тайм-аута кейса.
   */
  supportLogsDownloadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const logsPage = new SupportLogsDownloadPage(page);
    let prepareError: unknown;
    try {
      await logsPage.prepareCase();
      await use(logsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => logsPage.clearDownloadedFiles(),
      ]);
    }
  },
});
