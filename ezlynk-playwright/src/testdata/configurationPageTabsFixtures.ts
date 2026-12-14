import { ConfigurationPageTabsPage } from '../pages/ConfigurationPageTabsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_PAGE_TABS as data } from './configurationPageTabs.js';

/**
 * Фикстура кейса AA-900633-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает стартовую "Configurations"; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  configurationPageTabsPage: ConfigurationPageTabsPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationPageTabsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const configurationPageTabsPage = new ConfigurationPageTabsPage(page, attempt);
    let prepareError: unknown;
    try {
      await configurationPageTabsPage.prepareCase();
      await use(configurationPageTabsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configurationPageTabsPage.deleteCustomConfig(),
      ]);
    }
  },
});
