import { ThreeDimensionalGraphRotationPage } from '../pages/ThreeDimensionalGraphRotationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_MAP } from './threeDimensionalMap.js';

/**
 * Фикстура кейса AA-900721-001: вход техником A и профиль "AAT-REAL ECMTCM 1", открытый в ECU Editor,
 * до теста; закрытие ECU Editor без сохранения изменений после теста.
 */
export const test = defineTest.extend<{
  threeDimensionalGraphRotationPage: ThreeDimensionalGraphRotationPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: открытие редактора на стенде бывает дольше минуты.
   */
  threeDimensionalGraphRotationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_MAP.testTimeoutMs);
    const rotationPage = new ThreeDimensionalGraphRotationPage(page);
    let prepareError: unknown;
    try {
      await rotationPage.prepareCase();
      await use(rotationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => rotationPage.cleanUpCase(),
      ]);
    }
  },
});
