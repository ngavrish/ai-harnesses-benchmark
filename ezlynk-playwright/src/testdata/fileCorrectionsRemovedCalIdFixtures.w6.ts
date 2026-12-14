import { rm } from 'node:fs/promises';
import { FileCorrectionsRemovedCalIdPage } from '../pages/FileCorrectionsRemovedCalIdPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { FILE_CORRECTIONS_REMOVED_CAL_ID as data } from './fileCorrectionsRemovedCalId.w6.js';
import { createRunName } from './runData.w5.js';

/**
 * Фикстура кейса AA-901227-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл блока "PERFORM FILE CORRECTIONS PARAMETER" загружается обратно и нажимается "Submit"
 * (если стенд принял файл теста), сессия техника A закрывается, скачанный файл удаляется
 * (копия "AA-901227 corrections" существует только в памяти теста).
 */
export const test = defineTest.extend<{
  fileCorrectionsRemovedCalIdPage: FileCorrectionsRemovedCalIdPage;
}>({
  /**
   * Готовит исходный файл, его копию без Cal ID и сессию техника A; после теста возвращает исходный файл.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  fileCorrectionsRemovedCalIdPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const casePage = new FileCorrectionsRemovedCalIdPage(page);
    const originalPath = testInfo.outputPath(createRunName('AA-901227-original'));
    let prepareError: unknown;
    try {
      await casePage.prepareRemovedCalIdCase(originalPath);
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
