import { ThreeDimensionalMapPage } from '../pages/ThreeDimensionalMapPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_MAP } from './threeDimensionalMap.js';

/**
 * Фикстура кейса AA-900720-001: вход техником A и профиль "AAT-REAL ECMTCM 1", открытый в ECU Editor,
 * до теста; закрытие ECU Editor без сохранения изменений после теста.
 */
export const test = defineTest.extend<{ threeDimensionalMapPage: ThreeDimensionalMapPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: открытие редактора на стенде бывает дольше минуты.
   */
  threeDimensionalMapPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_MAP.testTimeoutMs);
    const threeDimensionalMapPage = new ThreeDimensionalMapPage(page);
    let prepareError: unknown;
    try {
      await threeDimensionalMapPage.prepareCase();
      await use(threeDimensionalMapPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => threeDimensionalMapPage.cleanUpCase(),
      ]);
    }
  },
});
