import { GlobalSearchConfigurationBreadcrumbsPage } from '../pages/GlobalSearchConfigurationBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GLOBAL_SEARCH_CONFIGURATION_BREADCRUMBS as data } from './globalSearchConfigurationBreadcrumbs.js';

/**
 * Фикстура кейса AA-901011-001: до теста (Preconditions) вход техником A, своя Custom ECM конфигурация
 * и страница "Customers"; после теста (Cleanup) поле поиска очищается и закрывается крестиком,
 * своя конфигурация удаляется.
 */
export const test = defineTest.extend<{
  globalSearchConfigurationBreadcrumbsPage: GlobalSearchConfigurationBreadcrumbsPage;
}>({
  /**
   * Готовит конфигурацию и страницу "Customers" техника A, убирает данные после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора и увеличенный срок для медленного стенда.
   */
  globalSearchConfigurationBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const globalSearchConfigurationBreadcrumbsPage = new GlobalSearchConfigurationBreadcrumbsPage(
      page,
      testInfo.repeatEachIndex,
    );
    try {
      await globalSearchConfigurationBreadcrumbsPage.prepareConfigurationCase();
      await use(globalSearchConfigurationBreadcrumbsPage);
    } finally {
      await globalSearchConfigurationBreadcrumbsPage.cleanUpConfigurationCase();
    }
  },
});
