import { EcuProfileRateDescriptionRemovePage } from '../pages/EcuProfileRateDescriptionRemovePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_DESCRIPTION_ADD as shared } from './ecuProfileRateDescriptionAdd.js';

/**
 * Фикстура кейса AA-900292-003: Preconditions до теста (вход техником A, "Rate B" обоим профилям,
 * описание "AA-900292-description-b", сессия техника B) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  rateDescriptionRemovePage: EcuProfileRateDescriptionRemovePage;
}>({
  /**
   * Готовит стартовую страницу кейса; после теста возвращает исходное описание "Rate B" и исходные
   * рейт-теги профилей через UI (Cleanup общий с AA-900292-001), закрывает сессию техника B.
   * @param fixtures — Браузерная страница теста и браузер для сессии техника B.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionRemovePage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(shared.testTimeoutMs);
    const rateDescriptionRemovePage = new EcuProfileRateDescriptionRemovePage(page, browser);
    let prepareError: unknown;
    try {
      await rateDescriptionRemovePage.prepareRateDescriptionRemoveCase();
      await use(rateDescriptionRemovePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => rateDescriptionRemovePage.restoreRateDescriptionAddCase(),
      ]);
    }
  },
});
