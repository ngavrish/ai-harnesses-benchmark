import { SecurityKeyDownloadPage } from '../pages/SecurityKeyDownloadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SECURITY_KEY_DOWNLOAD as data } from './securityKeyDownload.js';

/**
 * Фикстура кейса AA-901220-001: Preconditions до теста и Cleanup после него, в том числе после ошибки:
 * скачанный файл удаляется.
 */
export const test = defineTest.extend<{ securityKeyDownloadPage: SecurityKeyDownloadPage }>({
  /**
   * Открывает раздел "Security Key" администратором; после теста удаляет скачанные файлы.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  securityKeyDownloadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const securityKeyPage = new SecurityKeyDownloadPage(page);
    let prepareError: unknown;
    try {
      await securityKeyPage.prepareCase();
      await use(securityKeyPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => securityKeyPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
