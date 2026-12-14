import { ConfigurationsListContentPage } from '../pages/ConfigurationsListContentPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATIONS_LIST_CONTENT as data } from './configurationsListContent.w6.js';

/**
 * Фикстура кейса AA-900622-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает стартовую "Customers"; после теста (Cleanup) удаляет её.
 */
export const test = defineTest.extend<{
  configurationsListContentPage: ConfigurationsListContentPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationsListContentPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const configurationsListContentPage = new ConfigurationsListContentPage(page, attempt);
    let prepareError: unknown;
    try {
      await configurationsListContentPage.prepareCase();
      await use(configurationsListContentPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configurationsListContentPage.deleteCustomConfig(),
      ]);
    }
  },
});
