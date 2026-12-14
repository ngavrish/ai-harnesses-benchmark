import { ConfigurationMainInfoPage } from '../pages/ConfigurationMainInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_MAIN_INFO as data } from './configurationMainInfo.js';

/**
 * Фикстура кейса AA-900635-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её вкладку "MAIN INFO"; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  configurationMainInfoPage: ConfigurationMainInfoPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationMainInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const mainInfoPage = new ConfigurationMainInfoPage(page, attempt);
    let prepareError: unknown;
    try {
      await mainInfoPage.prepareCase();
      await mainInfoPage.openMainInfo(mainInfoPage.customConfigName);
      await use(mainInfoPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => mainInfoPage.deleteCustomConfig(),
      ]);
    }
  },
});
