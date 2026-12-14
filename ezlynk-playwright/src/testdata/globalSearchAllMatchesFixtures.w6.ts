import { GlobalSearchAllMatchesPage } from '../pages/GlobalSearchAllMatchesPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { GLOBAL_SEARCH_ALL_MATCHES as data } from './globalSearchAllMatches.w6.js';

/**
 * Фикстура кейса AA-901000-001: до теста (Preconditions) входит техником A, создаёт свою Custom
 * ECM-конфигурацию "AAT-REAL Custom ECM …", открывает "Customers" и записывает имена с "AAT-REAL";
 * после теста (Cleanup) очищает и закрывает поле поиска и удаляет свою конфигурацию.
 */
export const test = defineTest.extend<{
  globalSearchAllMatchesPage: GlobalSearchAllMatchesPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  globalSearchAllMatchesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const searchPage = new GlobalSearchAllMatchesPage(page, attempt);
    let prepareError: unknown;
    try {
      await searchPage.prepareCase();
      await use(searchPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => searchPage.closeSearch(),
        () => searchPage.deleteCustomConfig(),
      ]);
    }
  },
});
