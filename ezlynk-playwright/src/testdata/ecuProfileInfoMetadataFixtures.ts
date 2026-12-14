import { EcuProfileInfoMetadataPage } from '../pages/EcuProfileInfoMetadataPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_INFO_METADATA } from './ecuProfileInfoMetadata.js';

/**
 * Фикстура кейса AA-900330-001: вход техником A, производный профиль удалённого оригинала и
 * ECM-only OEM-профиль до теста; удаление созданных профилей и скачанного файла после теста.
 */
export const test = defineTest.extend<{ infoMetadataPage: EcuProfileInfoMetadataPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: два открытия ECU Editor и передача файла бывают долгими.
   */
  infoMetadataPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_INFO_METADATA.testTimeoutMs);
    const infoMetadataPage = new EcuProfileInfoMetadataPage(page);
    let prepareError: unknown;
    try {
      await infoMetadataPage.prepareInfoMetadataCase();
      await use(infoMetadataPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => infoMetadataPage.deleteInfoCaseProfiles(),
        () => infoMetadataPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
