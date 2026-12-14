import { EcuProfileReplaceRateTagPage } from '../pages/EcuProfileReplaceRateTagPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_RATE_TAG } from './ecuProfileReplaceRateTag.js';

/**
 * Фикстура кейса AA-900537-001: вход техником A, скачанные ECM/TCM, своя public-копия исходного профиля,
 * визард замены на шаге "6. Confirm replacement"; после теста удаление профилей прогона и файлов.
 */
export const test = defineTest.extend<{ replaceRateTagPage: EcuProfileReplaceRateTagPage }>({
  /**
   * Выполняет Preconditions кейса и уборку даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена профилей.
   */
  replaceRateTagPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_RATE_TAG.testTimeoutMs);
    ECU_PROFILE_REPLACE_RATE_TAG.repeat.index = testInfo.repeatEachIndex;
    const replaceRateTagPage = new EcuProfileReplaceRateTagPage(page);
    let prepareError: unknown;
    try {
      await replaceRateTagPage.prepareRateTagCase();
      await use(replaceRateTagPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceRateTagPage.deleteRateTagProfiles(),
        () => replaceRateTagPage.deleteDownloadedFiles(),
      ]);
    }
  },
});
