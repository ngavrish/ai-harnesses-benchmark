import { TechConfigurationBreadcrumbsPage } from '../pages/TechConfigurationBreadcrumbsPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_BREADCRUMBS_TECH as data } from './configurationBreadcrumbsTech.w6.js';

/**
 * Фикстура кейса AA-900634-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её страницу из "Configurations"; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  techConfigurationBreadcrumbsPage: TechConfigurationBreadcrumbsPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  techConfigurationBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const breadcrumbsPage = new TechConfigurationBreadcrumbsPage(page, attempt);
    let prepareError: unknown;
    try {
      await breadcrumbsPage.prepareCase();
      await breadcrumbsPage.openConfigurationPage();
      await use(breadcrumbsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => breadcrumbsPage.deleteCustomConfig(),
      ]);
    }
  },
});
