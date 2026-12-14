import { EcuProfileRateDescriptionChangePage } from '../pages/EcuProfileRateDescriptionChangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_DESCRIPTION_ADD as shared } from './ecuProfileRateDescriptionAdd.js';

/**
 * Фикстура кейса AA-900292-002: Preconditions до теста (вход техником A, "Rate B" обоим профилям,
 * описание "AA-900292-description-a", сессия техника B) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  rateDescriptionChangePage: EcuProfileRateDescriptionChangePage;
}>({
  /**
   * Готовит стартовую страницу кейса; после теста возвращает исходное описание "Rate B" и исходные
   * рейт-теги профилей через UI (Cleanup общий с AA-900292-001), закрывает сессию техника B.
   * @param fixtures — Браузерная страница теста и браузер для сессии техника B.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionChangePage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(shared.testTimeoutMs);
    const rateDescriptionChangePage = new EcuProfileRateDescriptionChangePage(page, browser);
    let prepareError: unknown;
    try {
      await rateDescriptionChangePage.prepareRateDescriptionChangeCase();
      await use(rateDescriptionChangePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => rateDescriptionChangePage.restoreRateDescriptionAddCase(),
      ]);
    }
  },
});
