import { TwoDimensionalBlendingPage } from '../pages/TwoDimensionalBlendingPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { TWO_DIMENSIONAL_BLENDING } from './twoDimensionalBlending.w5.js';

/**
 * Фикстура кейса AA-900718-001: вход техником A, черновой профиль и страница "ECU Profiles" до теста;
 * закрытие ECU Editor и удаление чернового профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ blendingPage: TwoDimensionalBlendingPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  blendingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(TWO_DIMENSIONAL_BLENDING.testTimeoutMs);
    const blendingPage = new TwoDimensionalBlendingPage(page);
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
