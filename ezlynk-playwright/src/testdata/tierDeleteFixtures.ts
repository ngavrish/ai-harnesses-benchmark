import { TierDeletePage } from '../pages/TierDeletePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_TIER_NUMBERING as tiersData } from './newTierNumbering.js';

/**
 * Фикстура кейса AA-900701-001: Preconditions до теста (вход техником A, draft-копия
 * "AAT-REAL ECMTCM 1" с тирами "Tier #1", "Tier #3" и созданным "+" тиром "Tier #4", стартовая
 * страница "ECU Profiles") и Cleanup после теста, в том числе после ошибки (оставшийся "Tier #4"
 * → "Remove", закрытие редактора, удаление копии).
 */
export const test = defineTest.extend<{ tierDeletePage: TierDeletePage }>({
  /**
   * Готовит копию профиля кейса; после теста убирает свой тир и копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  tierDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(tiersData.testTimeoutMs);
    const tierDeletePage = new TierDeletePage(page);
    let failure: unknown;
    try {
      await tierDeletePage.prepareTierCase();
      await use(tierDeletePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => tierDeletePage.cleanUpTierCase(),
      ]);
    }
  },
});
