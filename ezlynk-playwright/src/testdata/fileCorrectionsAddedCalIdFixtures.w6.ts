import { rm } from 'node:fs/promises';
import { FileCorrectionsAddedCalIdPage } from '../pages/FileCorrectionsAddedCalIdPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { FILE_CORRECTIONS_ADDED_CAL_ID as data } from './fileCorrectionsAddedCalId.js';
import { FILE_CORRECTIONS_REMOVED_CAL_ID as removedCalIdData } from './fileCorrectionsRemovedCalId.w6.js';
import { createRunName } from './runData.w5.js';

/**
 * Фикстура кейса AA-901230-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл блока "PERFORM FILE CORRECTIONS PARAMETER" загружается обратно и нажимается "Submit"
 * (если стенд принял файл теста), сессия техника A закрывается, скачанный исходный файл удаляется
 * (копия без Cal ID и "AA-901230 config" существуют только в памяти теста).
 */
export const test = defineTest.extend<{
  fileCorrectionsAddedCalIdPage: FileCorrectionsAddedCalIdPage;
}>({
  /**
   * Готовит исходный файл, файл "AA-901230 config" и сессию техника A; после теста возвращает исходный файл.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  fileCorrectionsAddedCalIdPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(removedCalIdData.testTimeoutMs);
    const casePage = new FileCorrectionsAddedCalIdPage(page);
    const originalPath = testInfo.outputPath(createRunName(data.originalFileBaseName));
    let prepareError: unknown;
    try {
      await casePage.prepareAddedCalIdCase(originalPath);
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
