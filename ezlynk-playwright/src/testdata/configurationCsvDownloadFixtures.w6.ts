import { ConfigurationCsvDownloadPage } from '../pages/ConfigurationCsvDownloadPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_CSV_DOWNLOAD as data } from './configurationCsvDownload.w6.js';

/**
 * Фикстура кейса AA-900636-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её вкладку "MAIN INFO"; после теста (Cleanup) удаляет скачанные
 * CSV-файлы и свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationCsvDownloadPage: ConfigurationCsvDownloadPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationCsvDownloadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const csvPage = new ConfigurationCsvDownloadPage(page, attempt);
    let prepareError: unknown;
    try {
      await csvPage.prepareCase();
      await csvPage.openMainInfo(csvPage.customConfigName);
      await use(csvPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => csvPage.deleteDownloads(),
        () => csvPage.deleteCustomConfig(),
      ]);
    }
  },
});
