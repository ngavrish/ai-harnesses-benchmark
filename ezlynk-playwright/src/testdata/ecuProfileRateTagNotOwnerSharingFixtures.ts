import { EcuProfileRateTagNotOwnerSharingPage } from '../pages/EcuProfileRateTagNotOwnerSharingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_TAG_NOT_OWNER_SHARING } from './ecuProfileRateTagNotOwnerSharing.js';

/**
 * Фикстура кейса AA-900364-001: вход техником A и открытая вкладка "TECH-TO-TECH SHARING"
 * расшаренного профиля "AAT-REAL B rated" до теста. Кейс данные не изменяет: уборки нет.
 */
export const test = defineTest.extend<{
  rateTagNotOwnerSharingPage: EcuProfileRateTagNotOwnerSharingPage;
}>({
  /**
   * Выполняет Preconditions кейса и передаёт ошибку подготовки в отчёт.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: загрузка профиля на стенде бывает дольше минуты.
   */
  rateTagNotOwnerSharingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RATE_TAG_NOT_OWNER_SHARING.testTimeoutMs);
    const rateTagNotOwnerSharingPage = new EcuProfileRateTagNotOwnerSharingPage(page);
    let prepareError: unknown;
    try {
      await rateTagNotOwnerSharingPage.prepareRateTagNotOwnerSharingCase();
      await use(rateTagNotOwnerSharingPage);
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
