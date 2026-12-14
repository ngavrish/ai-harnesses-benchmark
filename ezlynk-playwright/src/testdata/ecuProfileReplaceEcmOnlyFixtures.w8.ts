import { EcuProfileReplaceEcmOnlyPage } from '../pages/EcuProfileReplaceEcmOnlyPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_ECM_ONLY } from './ecuProfileReplaceEcmOnly.w8.js';

/**
 * Фикстура кейса AA-900529-001: вход техником A, скачанный R672350BCA.bin, свой public-профиль только с ECM
 * на Cal ID с FileUploadType = 1 и его вкладка INFO; после теста удаление профилей прогона и скачанного файла.
 */
export const test = defineTest.extend<{ replaceEcmOnlyPage: EcuProfileReplaceEcmOnlyPage }>({
  /**
   * Выполняет Preconditions кейса и уборку даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя профиля.
   */
  replaceEcmOnlyPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_ECM_ONLY.testTimeoutMs);
    ECU_PROFILE_REPLACE_ECM_ONLY.repeat.index = testInfo.repeatEachIndex;
    const replaceEcmOnlyPage = new EcuProfileReplaceEcmOnlyPage(page);
    let prepareError: unknown;
    try {
      await replaceEcmOnlyPage.prepareEcmOnlyCase();
      await use(replaceEcmOnlyPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceEcmOnlyPage.deleteEcmOnlyProfiles(),
        () => replaceEcmOnlyPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
