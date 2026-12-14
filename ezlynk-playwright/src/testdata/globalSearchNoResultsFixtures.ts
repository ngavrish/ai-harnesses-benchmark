import { GlobalSearchNoResultsPage } from '../pages/GlobalSearchNoResultsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GLOBAL_SEARCH_NO_RESULTS as data } from './globalSearchNoResults.js';

/**
 * Фикстура кейса AA-900999-001: до теста (Preconditions) вход техником A и страница "Customers";
 * после теста (Cleanup) поле поиска очищается и закрывается крестиком.
 */
export const test = defineTest.extend<{ globalSearchNoResultsPage: GlobalSearchNoResultsPage }>({
  /**
   * Готовит страницу "Customers" техника A и закрывает поиск после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  globalSearchNoResultsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const globalSearchNoResultsPage = new GlobalSearchNoResultsPage(page);
    await globalSearchNoResultsPage.prepareCase();
    try {
      await use(globalSearchNoResultsPage);
    } finally {
      await globalSearchNoResultsPage.clearSearch();
    }
  },
});
