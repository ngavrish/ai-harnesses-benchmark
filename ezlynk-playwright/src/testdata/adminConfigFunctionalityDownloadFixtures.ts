import { AdminConfigFunctionalityDownloadPage } from '../pages/AdminConfigFunctionalityDownloadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CONFIG_FUNCTIONALITY_DOWNLOAD as data } from './adminConfigFunctionalityDownload.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901232-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * скачанный файл удаляется.
 */
export const test = defineTest.extend<{
  adminConfigFunctionalityDownloadPage: AdminConfigFunctionalityDownloadPage;
}>({
  /**
   * Открывает раздел "Admin-Configurable Functionality" администратором; после теста удаляет скачанные файлы.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  adminConfigFunctionalityDownloadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const configPage = new AdminConfigFunctionalityDownloadPage(page);
    let prepareError: unknown;
    try {
      await configPage.prepareCase();
      await use(configPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
