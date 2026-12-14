import { ManageTiersScreenPage } from '../pages/ManageTiersScreenPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { MANAGE_TIERS_SCREEN as data } from './manageTiersScreen.js';

/**
 * Фикстура кейса AA-900696-001: Preconditions до теста (вход техником A, поиск профиля кейса,
 * стартовая страница "ECU Profiles") и Cleanup после теста (ECU Editor закрывается без сохранения),
 * в том числе после ошибки.
 */
export const test = defineTest.extend<{ manageTiersScreenPage: ManageTiersScreenPage }>({
  /**
   * Готовит сессию техника A; после теста закрывает ECU Editor без сохранения.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличения тайм-аута.
   */
  manageTiersScreenPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const manageTiersScreenPage = new ManageTiersScreenPage(page);
    let prepareError: unknown;
    try {
      await manageTiersScreenPage.prepareCase();
      await use(manageTiersScreenPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => manageTiersScreenPage.cleanUpCase(),
      ]);
    }
  },
});
