import { CloudPidsRestrictedFiltersPage } from '../pages/CloudPidsRestrictedFiltersPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_FILTERS as data } from './cloudPidsRestrictedFilters.w7.js';

/**
 * Фикстура кейса AA-901301-001: вход администратором, три Restricted-конфигурации прогона
 * ("AVAILABLE TO": email кейса, SN устройства, пусто) и вкладка "RESTRICTED".
 * Cleanup: фильтры очищаются, конфигурации прогона удаляются.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedFiltersPage: CloudPidsRestrictedFiltersPage;
}>({
  /**
   * Готовит вкладку "RESTRICTED", после теста выполняет Cleanup и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  cloudPidsRestrictedFiltersPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const filtersPage = new CloudPidsRestrictedFiltersPage(page);
    let prepareError: unknown;
    try {
      await filtersPage.prepareCase();
      await use(filtersPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => filtersPage.cleanCase(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
