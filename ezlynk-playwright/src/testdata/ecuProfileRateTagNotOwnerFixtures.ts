import { EcuProfileRateTagNotOwnerPage } from '../pages/EcuProfileRateTagNotOwnerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_TAG_NOT_OWNER } from './ecuProfileRateTagNotOwner.js';

/**
 * Фикстура кейса AA-900291-001: вход техником A и открытая папка Cal ID PUBLIC с профилем
 * "AAT-REAL B rated" и его рейт-тегом "Rate C" до теста. Кейс только читает данные: уборки нет.
 */
export const test = defineTest.extend<{ rateTagNotOwnerPage: EcuProfileRateTagNotOwnerPage }>({
  /**
   * Выполняет Preconditions кейса и передаёт ошибку подготовки в отчёт.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: загрузка списка на стенде бывает дольше минуты.
   */
  rateTagNotOwnerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RATE_TAG_NOT_OWNER.testTimeoutMs);
    const rateTagNotOwnerPage = new EcuProfileRateTagNotOwnerPage(page);
    let prepareError: unknown;
    try {
      await rateTagNotOwnerPage.prepareRateTagNotOwnerCase();
      await use(rateTagNotOwnerPage);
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
