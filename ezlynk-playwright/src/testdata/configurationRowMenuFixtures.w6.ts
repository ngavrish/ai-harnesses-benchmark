import { ConfigurationRowMenuPage } from '../pages/ConfigurationRowMenuPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_ROW_MENU as data } from './configurationRowMenu.w6.js';

/**
 * Фикстура кейса AA-900632-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает стартовую "Configurations"; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  configurationRowMenuPage: ConfigurationRowMenuPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationRowMenuPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const configurationRowMenuPage = new ConfigurationRowMenuPage(page, attempt);
    let prepareError: unknown;
    try {
      await configurationRowMenuPage.prepareCase();
      await use(configurationRowMenuPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configurationRowMenuPage.deleteCustomConfig(),
      ]);
    }
  },
});
