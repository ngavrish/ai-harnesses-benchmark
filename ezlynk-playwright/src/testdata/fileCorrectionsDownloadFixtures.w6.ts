import { FileCorrectionsDownloadPage } from '../pages/FileCorrectionsDownloadPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { FILE_CORRECTIONS_DOWNLOAD as data } from './fileCorrectionsDownload.js';

/**
 * Фикстура кейса AA-901225-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * скачанный файл удаляется.
 */
export const test = defineTest.extend<{ fileCorrectionsDownloadPage: FileCorrectionsDownloadPage }>(
  {
    /**
     * Открывает раздел "ECU Profile Parameters" администратором; после теста удаляет скачанные файлы.
     * @param fixtures — Браузерная страница администратора.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки текущего теста: тайм-аут.
     */
    fileCorrectionsDownloadPage: async ({ page }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const fileCorrectionsPage = new FileCorrectionsDownloadPage(page);
      let prepareError: unknown;
      try {
        await fileCorrectionsPage.prepareCase();
        await use(fileCorrectionsPage);
      } catch (error) {
        prepareError = error;
      } finally {
        await cleanUpAll([
          async () => {
            if (prepareError) throw prepareError;
          },
          () => fileCorrectionsPage.deleteDownloadedFiles(),
        ]);
      }
    },
  },
);
