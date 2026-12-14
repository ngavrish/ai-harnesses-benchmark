import { TierRenamePage } from '../pages/TierRenamePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_TIER_NUMBERING as tiersData } from './newTierNumbering.js';

/**
 * Фикстура кейса AA-900702-001: Preconditions до теста (вход техником A, draft-копия
 * "AAT-REAL ECMTCM 1" с тирами "Tier #1", "Tier #3" и созданными "+" тирами "Tier #4", "Tier #5",
 * стартовая страница "ECU Profiles") и Cleanup после теста, в том числе после ошибки ("Remove"
 * тиров "AA-900702 tier" и "Tier #5", закрытие редактора, удаление копии).
 */
export const test = defineTest.extend<{ tierRenamePage: TierRenamePage }>({
  /**
   * Готовит копию профиля кейса; после теста убирает свои тиры и копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  tierRenamePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(tiersData.testTimeoutMs);
    const tierRenamePage = new TierRenamePage(page);
    let failure: unknown;
    try {
      await tierRenamePage.prepareTierCase();
      await use(tierRenamePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => tierRenamePage.removeTestTiers(),
        () => tierRenamePage.cleanUpTierCase(),
      ]);
    }
  },
});
