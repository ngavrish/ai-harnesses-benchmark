import { CloudPidsRestrictedSearchPage } from '../pages/CloudPidsRestrictedSearchPage.w2.js';
import { test as defineTest } from '../uiFixtures.w2.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_SEARCH as data } from './cloudPidsRestrictedSearch.w2.js';

/**
 * Фикстура кейса AA-901302-001: вход администратором, две тестовые Restricted-конфигурации
 * с непересекающимися "Name" и "Version" и вкладка "RESTRICTED".
 * Шаги кейса данные не изменяют; после теста через UI удаляются только конфигурации,
 * которые создал этот прогон.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedSearchPage: CloudPidsRestrictedSearchPage;
}>({
  /**
   * Готовит вкладку "RESTRICTED", после теста выполняет Cleanup и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  cloudPidsRestrictedSearchPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const searchPage = new CloudPidsRestrictedSearchPage(page);
    let prepareError: unknown;
    try {
      await searchPage.prepareCase();
      await use(searchPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => searchPage.cleanCase(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
