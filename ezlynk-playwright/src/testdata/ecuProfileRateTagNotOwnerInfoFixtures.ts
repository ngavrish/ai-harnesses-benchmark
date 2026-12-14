import { EcuProfileRateTagNotOwnerInfoPage } from '../pages/EcuProfileRateTagNotOwnerInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_TAG_NOT_OWNER_INFO } from './ecuProfileRateTagNotOwnerInfo.js';

/**
 * Фикстура кейса AA-900343-001: вход техником A и открытая вкладка INFO расшаренного профиля
 * "AAT-REAL B rated" до теста. Кейс только читает данные: уборки нет.
 */
export const test = defineTest.extend<{
  rateTagNotOwnerInfoPage: EcuProfileRateTagNotOwnerInfoPage;
}>({
  /**
   * Выполняет Preconditions кейса и передаёт ошибку подготовки в отчёт.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: загрузка INFO на стенде бывает дольше минуты.
   */
  rateTagNotOwnerInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RATE_TAG_NOT_OWNER_INFO.testTimeoutMs);
    const rateTagNotOwnerInfoPage = new EcuProfileRateTagNotOwnerInfoPage(page);
    let prepareError: unknown;
    try {
      await rateTagNotOwnerInfoPage.prepareRateTagNotOwnerInfoCase();
      await use(rateTagNotOwnerInfoPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
