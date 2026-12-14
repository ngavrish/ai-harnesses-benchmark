import { EcuProfileDefaultRateTagPage } from '../pages/EcuProfileDefaultRateTagPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DEFAULT_RATE_TAG } from './ecuProfileDefaultRateTag.w6.js';

/**
 * Фикстура кейса AA-900416-001: вход техником A, ECM-файл и визард "Create ECU Profile" на шаге
 * "4. Select configuration" с "No configuration" до теста; закрытие визарда и удаление файла после теста.
 */
export const test = defineTest.extend<{ defaultRateTagPage: EcuProfileDefaultRateTagPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора и тайм-аут.
   */
  defaultRateTagPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DEFAULT_RATE_TAG.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const defaultRateTagPage = new EcuProfileDefaultRateTagPage(page, attempt);
    let prepareError: unknown;
    try {
      await defaultRateTagPage.prepareDefaultRateTagCase();
      await use(defaultRateTagPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => defaultRateTagPage.cleanUpDefaultRateTagCase(),
      ]);
    }
  },
});
