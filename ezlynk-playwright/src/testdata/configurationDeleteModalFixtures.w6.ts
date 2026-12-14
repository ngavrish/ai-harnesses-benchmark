import { ConfigurationDeleteModalPage } from '../pages/ConfigurationDeleteModalPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_DELETE_MODAL as data } from './configurationDeleteModal.w6.js';

/**
 * Фикстура кейса AA-900651-001: до теста (Preconditions) входит техником A, создаёт свои
 * Custom ECM и Extended ECM-конфигурации и открывает страницу custom-конфигурации; после теста
 * (Cleanup) закрывает окно удаления без подтверждения и удаляет свои конфигурации.
 */
export const test = defineTest.extend<{
  configurationDeleteModalPage: ConfigurationDeleteModalPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён конфигураций.
   */
  configurationDeleteModalPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const deletePage = new ConfigurationDeleteModalPage(page, attempt);
    let prepareError: unknown;
    try {
      await deletePage.prepareCase();
      await deletePage.createExtendedConfig();
      await deletePage.openConfigurationPage(deletePage.customConfigName);
      await use(deletePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => deletePage.closeOpenDeleteModal(),
        () => deletePage.deleteCustomConfig(),
        () => deletePage.deleteExtendedConfig(),
      ]);
    }
  },
});
