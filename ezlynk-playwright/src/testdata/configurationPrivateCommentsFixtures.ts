import { ConfigurationPrivateCommentsPage } from '../pages/ConfigurationPrivateCommentsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_PRIVATE_COMMENTS as data } from './configurationPrivateComments.js';

/**
 * Фикстура кейса AA-900639-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её вкладку "MAIN INFO"; после теста (Cleanup) очищает
 * комментарий и удаляет конфигурацию.
 */
export const test = defineTest.extend<{
  configurationPrivateCommentsPage: ConfigurationPrivateCommentsPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationPrivateCommentsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const commentsPage = new ConfigurationPrivateCommentsPage(page, attempt);
    let prepareError: unknown;
    try {
      await commentsPage.prepareCase();
      await commentsPage.openOwnMainInfo();
      await use(commentsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => commentsPage.clearComment(),
        () => commentsPage.deleteCustomConfig(),
      ]);
    }
  },
});
