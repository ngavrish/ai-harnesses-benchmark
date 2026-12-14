import { EcuMapFavoritesStarPage } from '../pages/EcuMapFavoritesStarPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { THREE_DIMENSIONAL_POINT_SELECTION } from './threeDimensionalPointSelection.js';

/**
 * Фикстура кейса AA-900744-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor на
 * мапе "Torque to Fuel Qty (EOM0)", которая не в избранном, до теста; после теста мапа исключается из
 * избранного, ECU Editor закрывается, черновой профиль удаляется.
 */
export const test = defineTest.extend<{
  mapFavoritesStarPage: EcuMapFavoritesStarPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  mapFavoritesStarPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(THREE_DIMENSIONAL_POINT_SELECTION.testTimeoutMs);
    const mapFavoritesStarPage = new EcuMapFavoritesStarPage(page);
    let prepareError: unknown;
    try {
      await mapFavoritesStarPage.prepareCase();
      await use(mapFavoritesStarPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mapFavoritesStarPage.cleanUpCase(),
      ]);
    }
  },
});
