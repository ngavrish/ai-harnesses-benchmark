import { DtcDefinitionsDownloadPage } from '../pages/DtcDefinitionsDownloadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DTC_DEFINITIONS_DOWNLOAD as data } from './dtcDefinitionsDownload.js';

/**
 * Фикстура кейса AA-901217-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * скачанный файл удаляется.
 */
export const test = defineTest.extend<{ dtcDefinitionsDownloadPage: DtcDefinitionsDownloadPage }>({
  /**
   * Открывает раздел "DTC Definitions" администратором; после теста удаляет скачанные файлы.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  dtcDefinitionsDownloadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const dtcPage = new DtcDefinitionsDownloadPage(page);
    let prepareError: unknown;
    try {
      await dtcPage.prepareCase();
      await use(dtcPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => dtcPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
