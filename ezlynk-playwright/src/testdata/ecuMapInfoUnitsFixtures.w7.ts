import { EcuMapInfoUnitsPage } from '../pages/EcuMapInfoUnitsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_MAP_INFO_UNITS } from './ecuMapInfoUnits.w7.js';

/**
 * Фикстура кейса AA-900739-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor
 * до теста; закрытие ECU Editor без сохранения и удаление чернового профиля после теста.
 */
export const test = defineTest.extend<{
  mapInfoUnitsPage: EcuMapInfoUnitsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  mapInfoUnitsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_MAP_INFO_UNITS.testTimeoutMs);
    const mapInfoUnitsPage = new EcuMapInfoUnitsPage(page);
    let prepareError: unknown;
    try {
      await mapInfoUnitsPage.prepareCase();
      await use(mapInfoUnitsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mapInfoUnitsPage.cleanUpCase(),
      ]);
    }
  },
});
