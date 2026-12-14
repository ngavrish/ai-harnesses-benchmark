import { ThreeDimensionalBlendingPage } from '../pages/ThreeDimensionalBlendingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_BLENDING as data } from './threeDimensionalBlending.js';

/**
 * Фикстуры кейса AA-900730-001: техник A с черновиком прогона "AA-900730 draft" и стартовой страницей
 * "ECU Profiles". Cleanup: ECU Editor закрывается, черновик прогона удаляется.
 */
export const test = defineTest.extend<{
  threeDimensionalBlendingPage: ThreeDimensionalBlendingPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест после Preconditions.
   * @param testInfo — Данные теста: номер повтора и таймаут.
   */
  threeDimensionalBlendingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const blendingPage = new ThreeDimensionalBlendingPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await blendingPage.prepareBlendingCase();
      await use(blendingPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => blendingPage.cleanUpCase(),
      ]);
    }
  },
});
