import { ConfigurationPageMenuPage } from '../pages/ConfigurationPageMenuPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_PAGE_MENU as data } from './configurationPageMenu.w6.js';

/**
 * Фикстура кейса AA-900637-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её страницу; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  configurationPageMenuPage: ConfigurationPageMenuPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationPageMenuPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const menuPage = new ConfigurationPageMenuPage(page, attempt);
    let prepareError: unknown;
    try {
      await menuPage.prepareCase();
      await menuPage.openConfigurationPage(menuPage.customConfigName);
      await use(menuPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => menuPage.deleteCustomConfig(),
      ]);
    }
  },
});
