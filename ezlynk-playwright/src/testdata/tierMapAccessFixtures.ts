import { TierMapAccessPage } from '../pages/TierMapAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_TIER_NUMBERING as tiersData } from './newTierNumbering.js';

/**
 * Фикстура кейса AA-900704-001: Preconditions до теста (вход техником A, draft-копия
 * "AAT-REAL ECMTCM 1" с тирами "Tier #1", "Tier #3" и созданным кнопкой "+" "Tier #4" без мапы
 * "Vehicle Speed Limits", стартовая страница "ECU Profiles") и Cleanup после теста, в том числе
 * после ошибки ("Tier #4" → "Remove", закрытие редактора, удаление копии).
 */
export const test = defineTest.extend<{ tierMapAccessPage: TierMapAccessPage }>({
  /**
   * Готовит копию профиля кейса; после теста убирает тестовый тир и копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  tierMapAccessPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(tiersData.testTimeoutMs);
    const tierMapAccessPage = new TierMapAccessPage(page);
    let failure: unknown;
    try {
      await tierMapAccessPage.prepareTierCase();
      await use(tierMapAccessPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => tierMapAccessPage.cleanUpTierCase(),
      ]);
    }
  },
});
