import { EcuMapsSectionCollapsePage } from '../pages/EcuMapsSectionCollapsePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_MAP_INFO_UNITS } from './ecuMapInfoUnits.w7.js';

/**
 * Фикстура кейса AA-900743-001: вход техником A, черновой профиль этого прогона открыт в ECU Editor на
 * мапе "Vehicle Speed Limits" с открытыми "Info" и "Notes" до теста; после теста секция с мапами
 * разворачивается при необходимости, ECU Editor закрывается без сохранения, черновой профиль удаляется.
 */
export const test = defineTest.extend<{
  mapsSectionCollapsePage: EcuMapsSectionCollapsePage;
}>({
  /**
   * Выполняет Preconditions кейса и уборку подготовки даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копия профиля и открытие редактора бывают дольше минуты.
   */
  mapsSectionCollapsePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_MAP_INFO_UNITS.testTimeoutMs);
    const mapsSectionCollapsePage = new EcuMapsSectionCollapsePage(page);
    let prepareError: unknown;
    try {
      await mapsSectionCollapsePage.prepareCase();
      await use(mapsSectionCollapsePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mapsSectionCollapsePage.cleanUpCase(),
      ]);
    }
  },
});
