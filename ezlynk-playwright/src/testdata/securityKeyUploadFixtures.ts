import { rm } from 'node:fs/promises';
import { SecurityKeyUploadPage } from '../pages/SecurityKeyUploadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { createRunName } from './runData.js';
import { SECURITY_KEY_UPLOAD as data } from './securityKeyUpload.js';

/**
 * Фикстура кейса AA-901221-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл "Security Key" загружается обратно и нажимается "Submit", скачанный файл удаляется
 * (копия "AA-901221-new" существует только в памяти теста).
 */
export const test = defineTest.extend<{ securityKeyUploadPage: SecurityKeyUploadPage }>({
  /**
   * Готовит исходный файл и его копию; после теста возвращает исходный файл конфигурации.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  securityKeyUploadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const uploadPage = new SecurityKeyUploadPage(page);
    const originalPath = testInfo.outputPath(createRunName('AA-901221-original'));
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
