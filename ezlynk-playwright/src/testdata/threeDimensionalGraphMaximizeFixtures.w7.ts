import { ThreeDimensionalGraphMaximizePage } from '../pages/ThreeDimensionalGraphMaximizePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_GRAPH_MAXIMIZE } from './threeDimensionalGraphMaximize.w7.js';

/**
 * Фикстура кейса AA-900738-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor
 * до теста; возврат графика к исходному размеру, закрытие ECU Editor и удаление чернового профиля после теста.
 */
export const test = defineTest.extend<{
  graphMaximizePage: ThreeDimensionalGraphMaximizePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  graphMaximizePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_GRAPH_MAXIMIZE.testTimeoutMs);
    const graphMaximizePage = new ThreeDimensionalGraphMaximizePage(page);
    let prepareError: unknown;
    try {
      await graphMaximizePage.prepareCase();
      await use(graphMaximizePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => graphMaximizePage.cleanUpCase(),
      ]);
    }
  },
});
