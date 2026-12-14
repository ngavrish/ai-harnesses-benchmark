import { EcuProfileManageTiersAccessPage } from '../pages/EcuProfileManageTiersAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MANAGE_TIERS_ACCESS as data } from './ecuProfileManageTiersAccess.js';

/**
 * Фикстура кейса AA-900695-001: Preconditions до теста (вход техником A, вход техником B в
 * отдельной сессии, поиск профилей кейса, стартовая страница "ECU Profiles") и Cleanup после
 * теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ manageTiersAccessPage: EcuProfileManageTiersAccessPage }>({
  /**
   * Готовит сессии техников; после теста закрывает ECU Editor без сохранения и сессию техника B.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  manageTiersAccessPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const manageTiersAccessPage = new EcuProfileManageTiersAccessPage(page);
    let prepareError: unknown;
    try {
      await manageTiersAccessPage.prepareCase();
      await use(manageTiersAccessPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => manageTiersAccessPage.cleanUpCase(),
      ]);
    }
  },
});
