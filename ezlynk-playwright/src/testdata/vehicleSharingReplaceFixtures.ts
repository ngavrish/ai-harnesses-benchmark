import { VehicleSharingReplacePage } from '../pages/VehicleSharingReplacePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { createRunName } from './runData.js';
import { VEHICLE_SHARING_REPLACE as data } from './vehicleSharingReplace.js';

/**
 * Фикстура кейса AA-901216-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * исходный файл конфигурации загружается обратно и нажимается "Submit", скачанные файлы удаляются,
 * контекст мобильного запроса закрывается.
 */
export const test = defineTest.extend<{ vehicleSharingReplacePage: VehicleSharingReplacePage }>({
  /**
   * Готовит исходный файл и его копию; после теста возвращает исходный файл конфигурации.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут и каталог результатов.
   */
  vehicleSharingReplacePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const replacePage = new VehicleSharingReplacePage(page);
    const originalPath = testInfo.outputPath(
      `${createRunName(data.originalFileBaseName)}${data.fileExtension}`,
    );
    let prepareError: unknown;
    try {
      await replacePage.prepareReplaceCase(originalPath);
      await use(replacePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replacePage.restoreOriginalFile(),
        () => replacePage.deleteDownloadedFiles(),
        () => replacePage.disposeMobileSession(),
      ]);
    }
  },
});
