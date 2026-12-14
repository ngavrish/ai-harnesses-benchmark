import { GlobalSearchExpandPage } from '../pages/GlobalSearchExpandPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { GLOBAL_SEARCH_EXPAND as data } from './globalSearchExpand.js';

/**
 * Фикстура кейса AA-900997-001: до теста (Preconditions) вход техником A и страница "Customers".
 * Кейс данные не меняет, Cleanup не требуется.
 */
export const test = defineTest.extend<{ globalSearchExpandPage: GlobalSearchExpandPage }>({
  /**
   * Готовит страницу "Customers" техника A.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  globalSearchExpandPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const globalSearchExpandPage = new GlobalSearchExpandPage(page);
    await globalSearchExpandPage.prepareCase();
    await use(globalSearchExpandPage);
  },
});
