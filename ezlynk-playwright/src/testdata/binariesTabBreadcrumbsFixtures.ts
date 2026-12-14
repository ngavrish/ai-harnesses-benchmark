import { BinariesTabBreadcrumbsPage } from '../pages/BinariesTabBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BINARIES_TAB_BREADCRUMBS as data } from './binariesTabBreadcrumbs.js';

/**
 * Фикстура кейса AA-900344-001: Preconditions до теста (вход техником A, вкладка
 * "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM public"). Данные кейса не изменяются,
 * поэтому Cleanup не нужен.
 */
export const test = defineTest.extend<{ binariesTabBreadcrumbsPage: BinariesTabBreadcrumbsPage }>({
  /**
   * Готовит стартовую страницу кейса и передаёт её тесту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: прокрутка папки Cal ID бывает дольше минуты.
   */
  binariesTabBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const binariesTabBreadcrumbsPage = new BinariesTabBreadcrumbsPage(page);
    await binariesTabBreadcrumbsPage.prepareBinariesTabCase();
    await use(binariesTabBreadcrumbsPage);
  },
});
