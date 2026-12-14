import { BinariesTabBreadcrumbsPage } from '../pages/BinariesTabBreadcrumbsPage.w6.js';
import { test as defineTest } from '../uiFixtures.js';
import { BINARIES_TAB_BREADCRUMBS as data } from './binariesTabBreadcrumbs.w6.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900344-001: Preconditions до теста (вход техником A, вкладка "BINARIES & CONFIGURATIONS"
 * профиля "AAT-REAL ECMTCM public"). Данные кейса не изменяются, поэтому Cleanup не нужен.
 */
export const test = defineTest.extend<{ binariesBreadcrumbsPage: BinariesTabBreadcrumbsPage }>({
  /**
   * Готовит стартовую страницу кейса, передаёт её тесту и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут.
   */
  binariesBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const binariesBreadcrumbsPage = new BinariesTabBreadcrumbsPage(page);
    let prepareError: unknown;
    try {
      await binariesBreadcrumbsPage.prepareBinariesTabCase();
      await use(binariesBreadcrumbsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
