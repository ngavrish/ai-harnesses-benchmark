import { NewTierNumberingPage } from '../pages/NewTierNumberingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NEW_TIER_NUMBERING as data } from './newTierNumbering.js';

/**
 * Фикстура кейса AA-900700-001: Preconditions до теста (вход техником A, draft-копия
 * "AAT-REAL ECMTCM 1" с тирами кейса, стартовая страница "ECU Profiles") и Cleanup после теста,
 * в том числе после ошибки ("Tier #4" → "Remove", закрытие редактора, удаление копии).
 */
export const test = defineTest.extend<{ newTierNumberingPage: NewTierNumberingPage }>({
  /**
   * Готовит копию профиля кейса; после теста убирает созданный тир и копию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  newTierNumberingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const newTierNumberingPage = new NewTierNumberingPage(page);
    let failure: unknown;
    try {
      await newTierNumberingPage.prepareTierCase();
      await use(newTierNumberingPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => newTierNumberingPage.cleanUpTierCase(),
      ]);
    }
  },
});
