import { rm } from 'node:fs/promises';
import { FileCorrectionsEcmRemovedPage } from '../pages/FileCorrectionsEcmRemovedPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { FILE_CORRECTIONS_REMOVED_CAL_ID as removedCalIdData } from './fileCorrectionsRemovedCalId.w6.js';
import { FILE_CORRECTIONS_ECM_REMOVED as data } from './fileCorrectionsEcmRemoved.js';
import { createRunName } from './runData.w5.js';

/**
 * Фикстура кейса AA-901229-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл блока "PERFORM FILE CORRECTIONS PARAMETER" загружается обратно и нажимается "Submit"
 * (если стенд принял файл теста), сессия техника A закрывается, скачанный файл удаляется
 * (копия "AA-901229 config" существует только в памяти теста).
 */
export const test = defineTest.extend<{
  fileCorrectionsEcmRemovedPage: FileCorrectionsEcmRemovedPage;
}>({
  /**
   * Готовит исходный файл, его копию без модуля ECM у Cal ID и сессию техника A; после теста возвращает исходный файл.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  fileCorrectionsEcmRemovedPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(removedCalIdData.testTimeoutMs);
    const casePage = new FileCorrectionsEcmRemovedPage(page);
    const originalPath = testInfo.outputPath(createRunName(data.originalFileBaseName));
    let prepareError: unknown;
    try {
      await casePage.prepareEcmRemovedCase(originalPath);
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.restoreOriginalFile(),
        () => casePage.closeTechnicianSession(),
        () => casePage.deleteDownloadedFiles(),
        () => rm(originalPath, { force: true }),
      ]);
    }
  },
});
