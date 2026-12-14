import { rm } from 'node:fs/promises';
import { AdminConfigFunctionalityUploadPage } from '../pages/AdminConfigFunctionalityUploadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CONFIG_FUNCTIONALITY_UPLOAD as data } from './adminConfigFunctionalityUpload.js';
import { cleanUpAll } from './cleanup.js';
import { createRunName } from './runData.js';

/**
 * Фикстура кейса AA-901233-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл "Admin-Configurable Functionality" загружается обратно ("Confirm" и "Submit"), скачанные
 * файлы удаляются (копия "AA-901233 config" существует только в памяти теста).
 */
export const test = defineTest.extend<{
  adminConfigFunctionalityUploadPage: AdminConfigFunctionalityUploadPage;
}>({
  /**
   * Готовит исходный файл и его копию; после теста возвращает исходный файл конфигурации.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  adminConfigFunctionalityUploadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const uploadPage = new AdminConfigFunctionalityUploadPage(page);
    const originalPath = testInfo.outputPath(createRunName(data.originalFileBaseName));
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
