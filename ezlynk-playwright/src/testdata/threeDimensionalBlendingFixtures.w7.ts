import { ThreeDimensionalBlendingPage } from '../pages/ThreeDimensionalBlendingPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_BLENDING } from './threeDimensionalBlending.w7.js';

/**
 * Фикстура кейса AA-900730-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor и удаление чернового профиля этого прогона после теста.
 */
export const test = defineTest.extend<{
  blendingPage: ThreeDimensionalBlendingPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: черновик создаётся и открывается в редакторе через UI, это
   * бывает дольше минуты.
   */
  blendingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_BLENDING.testTimeoutMs);
    const blendingPage = new ThreeDimensionalBlendingPage(page);
    let prepareError: unknown;
    try {
      await blendingPage.prepareCase();
      await use(blendingPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => blendingPage.cleanUpCase(),
      ]);
    }
  },
});
