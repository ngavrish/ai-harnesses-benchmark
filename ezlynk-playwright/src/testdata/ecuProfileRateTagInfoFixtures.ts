import { EcuProfileRateTagInfoPage } from '../pages/EcuProfileRateTagInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MANAGE_TIERS_ACCESS as editorData } from './ecuProfileManageTiersAccess.js';

/**
 * Фикстура кейса AA-900694-001: Preconditions до теста (вход техником A, вход техником B в
 * отдельной сессии, поиск профилей кейса, стартовая страница "ECU Profiles") и Cleanup после
 * теста, в том числе после ошибки. Данные стенда не изменяются.
 */
export const test = defineTest.extend<{ rateTagInfoPage: EcuProfileRateTagInfoPage }>({
  /**
   * Готовит сессии техников; после теста закрывает ECU Editor и сессию техника B.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  rateTagInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(editorData.testTimeoutMs);
    const rateTagInfoPage = new EcuProfileRateTagInfoPage(page);
    let prepareError: unknown;
    try {
      await rateTagInfoPage.prepareCase();
      await use(rateTagInfoPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => rateTagInfoPage.cleanUpCase(),
      ]);
    }
  },
});
