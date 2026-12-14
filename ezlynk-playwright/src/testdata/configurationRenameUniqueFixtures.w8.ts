import { ConfigurationRenameUniquePage } from '../pages/ConfigurationRenameUniquePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_RENAME_UNIQUE as data } from './configurationRenameUnique.w8.js';

/**
 * Фикстура кейса AA-900655-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её страницу; после теста (Cleanup) закрывает визард, если он
 * открыт, возвращает исходное имя через "Rename" и удаляет свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationRenameUniquePage: ConfigurationRenameUniquePage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён.
   */
  configurationRenameUniquePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const renamePage = new ConfigurationRenameUniquePage(page, attempt);
    let prepareError: unknown;
    try {
      await renamePage.prepareCase();
      await renamePage.openConfigurationFromList(renamePage.customConfigName);
      await use(renamePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => renamePage.closeOpenRenameWizard(),
        () => renamePage.restoreOriginalName(),
        () => renamePage.deleteCustomConfig(),
      ]);
    }
  },
});
