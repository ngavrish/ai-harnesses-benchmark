import { EcuProfileSharedRateChangePage } from '../pages/EcuProfileSharedRateChangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SHARED_RATE_CHANGE as data } from './ecuProfileSharedRateChange.js';

/**
 * Фикстура кейса AA-900290-001: Preconditions до теста (вход техником A, шара "AAT-REAL ECMTCM public"
 * технику B, рейт-тег "Unrated", PUBLIC папка Cal ID) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  sharedRateChangePage: EcuProfileSharedRateChangePage;
}>({
  /**
   * Готовит стартовую страницу кейса; после теста возвращает рейт-тег "Unrated" и снимает шару,
   * если её создала подготовка.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  sharedRateChangePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sharedRateChangePage = new EcuProfileSharedRateChangePage(page);
    let prepareError: unknown;
    try {
      await sharedRateChangePage.prepareSharedRateChangeCase();
      await use(sharedRateChangePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sharedRateChangePage.restoreSharedRateChangeCase(),
      ]);
    }
  },
});
