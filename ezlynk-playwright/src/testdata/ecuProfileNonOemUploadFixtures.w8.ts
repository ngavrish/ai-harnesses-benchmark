import { EcuProfileNonOemUploadPage } from '../pages/EcuProfileNonOemUploadPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_NON_OEM_UPLOAD } from './ecuProfileNonOemUpload.w8.js';

/**
 * Фикстура кейса AA-900410-001: вход техником A, скачанные ECM/TCM-файлы, записанные "Applicable Vehicles"
 * и пустой ECU Editor до теста; удаление созданного профиля и скачанных файлов после теста.
 */
export const test = defineTest.extend<{ nonOemUploadPage: EcuProfileNonOemUploadPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов на стенде бывает дольше минуты.
   */
  nonOemUploadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_NON_OEM_UPLOAD.testTimeoutMs);
    const nonOemUploadPage = new EcuProfileNonOemUploadPage(page);
    let prepareError: unknown;
    try {
      await nonOemUploadPage.prepareUploadCase();
      await use(nonOemUploadPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => nonOemUploadPage.cleanUpUploadCase(),
      ]);
    }
  },
});
