import { ConfigurationReplaceModulePage } from '../pages/ConfigurationReplaceModulePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_REPLACE_MODULE as data } from './configurationReplaceModule.w8.js';

/**
 * Фикстура кейса AA-900658-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её страницу; после теста (Cleanup) закрывает визард замены без
 * сохранения и удаляет свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationReplaceModulePage: ConfigurationReplaceModulePage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён.
   */
  configurationReplaceModulePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const replacePage = new ConfigurationReplaceModulePage(page, attempt);
    let prepareError: unknown;
    try {
      await replacePage.prepareCase();
      await replacePage.openConfigurationFromList(replacePage.customConfigName);
      await use(replacePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replacePage.closeOpenReplaceWizard(),
        () => replacePage.deleteCustomConfig(),
      ]);
    }
  },
});
