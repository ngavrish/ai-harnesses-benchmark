import { TwoDimensionalMapsPage } from '../pages/TwoDimensionalMapsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TWO_DIMENSIONAL_MAPS } from './twoDimensionalMaps.js';

/**
 * Фикстура кейса AA-900712-001: вход техником A и профиль "AAT-REAL ECMTCM 1", открытый в ECU Editor,
 * до теста; закрытие ECU Editor без сохранения изменений после теста.
 */
export const test = defineTest.extend<{ twoDimensionalMapsPage: TwoDimensionalMapsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: открытие редактора на стенде бывает дольше минуты.
   */
  twoDimensionalMapsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(TWO_DIMENSIONAL_MAPS.testTimeoutMs);
    const twoDimensionalMapsPage = new TwoDimensionalMapsPage(page);
    let prepareError: unknown;
    try {
      await twoDimensionalMapsPage.prepareCase();
      await use(twoDimensionalMapsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => twoDimensionalMapsPage.cleanUpCase(),
      ]);
    }
  },
});
