import { TierClonePage } from '../pages/TierClonePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_TIER_NUMBERING as tiersData } from './newTierNumbering.js';

/**
 * Фикстура кейса AA-900703-001: Preconditions до теста (вход техником A, draft-копия
 * "AAT-REAL ECMTCM 1" с тирами "Tier #1" и "Tier #3", в "Tier #3" отмечены "Vehicle Speed Limits" и
 * "Traction Control", стартовая страница "ECU Profiles") и Cleanup после теста, в том числе после
 * ошибки (клон "Tier #4" → "Remove", закрытие редактора, удаление копии).
 */
export const test = defineTest.extend<{ tierClonePage: TierClonePage }>({
  /**
   * Готовит копию профиля кейса; после теста убирает клон тира и копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  tierClonePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(tiersData.testTimeoutMs);
    const tierClonePage = new TierClonePage(page);
    let failure: unknown;
    try {
      await tierClonePage.prepareTierCase();
      await use(tierClonePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => tierClonePage.cleanUpTierCase(),
      ]);
    }
  },
});
