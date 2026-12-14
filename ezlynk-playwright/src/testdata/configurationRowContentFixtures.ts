import { ConfigurationRowContentPage } from '../pages/ConfigurationRowContentPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_ROW_CONTENT as data } from './configurationRowContent.js';

/**
 * Фикстура кейса AA-900624-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает стартовую "Configurations"; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  configurationRowContentPage: ConfigurationRowContentPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationRowContentPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const configurationRowContentPage = new ConfigurationRowContentPage(page, attempt);
    let prepareError: unknown;
    try {
      await configurationRowContentPage.prepareCase();
      await use(configurationRowContentPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configurationRowContentPage.deleteCustomConfig(),
      ]);
    }
  },
});
