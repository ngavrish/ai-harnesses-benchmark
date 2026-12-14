import { GlobalSearchEcuProfileResultPage } from '../pages/GlobalSearchEcuProfileResultPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { GLOBAL_SEARCH_ECU_PROFILE_RESULT as data } from './globalSearchEcuProfileResult.js';

/**
 * Фикстура кейса AA-901009-001: до теста (Preconditions) вход техником A и страница "Customers";
 * после теста (Cleanup) поле поиска очищается и закрывается крестиком.
 */
export const test = defineTest.extend<{
  globalSearchEcuProfileResultPage: GlobalSearchEcuProfileResultPage;
}>({
  /**
   * Готовит страницу "Customers" техника A и закрывает поиск после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  globalSearchEcuProfileResultPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const globalSearchEcuProfileResultPage = new GlobalSearchEcuProfileResultPage(page);
    await globalSearchEcuProfileResultPage.prepareCase();
    try {
      await use(globalSearchEcuProfileResultPage);
    } finally {
      await globalSearchEcuProfileResultPage.clearSearch();
    }
  },
});
