import { EcuProfileRateDescriptionReadOnlyPage } from '../pages/EcuProfileRateDescriptionReadOnlyPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_DESCRIPTION_READ_ONLY } from './ecuProfileRateDescriptionReadOnly.js';

/**
 * Фикстура кейса AA-900418-001: вход техником A и визард "Add ECU Profile" на шаге "5. Add details"
 * до теста; закрытие визарда без создания профиля и удаление скачанного файла после теста.
 */
export const test = defineTest.extend<{
  rateDescriptionReadOnlyPage: EcuProfileRateDescriptionReadOnlyPage;
}>({
  /**
   * Готовит шаг "5. Add details" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов на стенде бывает дольше минуты.
   */
  rateDescriptionReadOnlyPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RATE_DESCRIPTION_READ_ONLY.testTimeoutMs);
    const casePage = new EcuProfileRateDescriptionReadOnlyPage(page);
    let prepareError: unknown;
    try {
      await casePage.prepareRateDescriptionCase();
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.cleanUpAddDetailsCase(),
      ]);
    }
  },
});
