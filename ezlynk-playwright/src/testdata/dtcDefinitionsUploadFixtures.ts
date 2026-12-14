import { rm } from 'node:fs/promises';
import { DtcDefinitionsUploadPage } from '../pages/DtcDefinitionsUploadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DTC_DEFINITIONS_UPLOAD as data } from './dtcDefinitionsUpload.js';
import { createRunName } from './runData.js';

/**
 * Фикстура кейса AA-901235-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл "DTC Definitions" загружается обратно и нажимается "Submit", скачанный файл удаляется
 * (новый файл "AA-901235 DTC" существует только в памяти теста).
 */
export const test = defineTest.extend<{ dtcDefinitionsUploadPage: DtcDefinitionsUploadPage }>({
  /**
   * Готовит исходный и новый файлы; после теста возвращает исходный файл.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  dtcDefinitionsUploadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const uploadPage = new DtcDefinitionsUploadPage(page);
    const originalPath = testInfo.outputPath(createRunName('AA-901235-original'));
    let prepareError: unknown;
    try {
      await uploadPage.prepareUploadCase(originalPath);
      await use(uploadPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => uploadPage.restoreOriginalFile(),
        () => uploadPage.deleteDownloadedFiles(),
        () => rm(originalPath, { force: true }),
      ]);
    }
  },
});
