import { rm } from 'node:fs/promises';
import { FileCorrectionsUploadPage } from '../pages/FileCorrectionsUploadPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { FILE_CORRECTIONS_UPLOAD as data } from './fileCorrectionsUpload.js';
import { createRunName } from './runData.w5.js';

/**
 * Фикстура кейса AA-901226-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл блока "PERFORM FILE CORRECTIONS PARAMETER" загружается обратно и нажимается "Submit",
 * скачанный файл удаляется (копия "AA-901226 corrections" существует только в памяти теста).
 */
export const test = defineTest.extend<{ fileCorrectionsUploadPage: FileCorrectionsUploadPage }>({
  /**
   * Готовит исходный файл и его копию; после теста возвращает исходный файл конфигурации.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  fileCorrectionsUploadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const uploadPage = new FileCorrectionsUploadPage(page);
    const originalPath = testInfo.outputPath(createRunName('AA-901226-original'));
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
