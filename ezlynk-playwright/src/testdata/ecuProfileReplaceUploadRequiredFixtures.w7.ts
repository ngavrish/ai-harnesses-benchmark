import { EcuProfileReplaceUploadRequiredPage } from '../pages/EcuProfileReplaceUploadRequiredPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_UPLOAD_REQUIRED } from './ecuProfileReplaceUploadRequired.w7.js';

/**
 * Фикстура кейса AA-900519-001: вход техником A, скачанные ECM/TCM-файлы и вкладка INFO профиля
 * "AAT-REAL ECMTCM 1" до теста; закрытие визарда замены без подтверждения и удаление файлов после теста.
 */
export const test = defineTest.extend<{
  replaceUploadRequiredPage: EcuProfileReplaceUploadRequiredPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  replaceUploadRequiredPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_UPLOAD_REQUIRED.testTimeoutMs);
    const replaceUploadRequiredPage = new EcuProfileReplaceUploadRequiredPage(page);
    let prepareError: unknown;
    try {
      await replaceUploadRequiredPage.prepareUploadRequiredCase();
      await use(replaceUploadRequiredPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceUploadRequiredPage.cleanUpUploadRequiredCase(),
      ]);
    }
  },
});
