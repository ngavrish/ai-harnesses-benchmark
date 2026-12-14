import { SharingTabBreadcrumbsPage } from '../pages/SharingTabBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { SHARING_TAB_BREADCRUMBS as data } from './sharingTabBreadcrumbs.js';

/**
 * Фикстура кейса AA-900354-001: Preconditions до теста (вход техником A, вкладка
 * "TECH-TO-TECH SHARING (X)" профиля "AAT-REAL ECMTCM public"). Данные кейса не изменяются,
 * поэтому Cleanup не нужен.
 */
export const test = defineTest.extend<{ sharingTabBreadcrumbsPage: SharingTabBreadcrumbsPage }>({
  /**
   * Готовит стартовую страницу кейса и передаёт её тесту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: прокрутка папки Cal ID бывает дольше минуты.
   */
  sharingTabBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sharingTabBreadcrumbsPage = new SharingTabBreadcrumbsPage(page);
    await sharingTabBreadcrumbsPage.prepareSharingTabCase();
    await use(sharingTabBreadcrumbsPage);
  },
});
