import { ConfigurationRenameDuplicatePage } from '../pages/ConfigurationRenameDuplicatePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_RENAME_DUPLICATE as data } from './configurationRenameDuplicate.w6.js';

/**
 * Фикстура кейса AA-900656-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её страницу; после теста (Cleanup) закрывает окно
 * переименования без сохранения и удаляет свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationRenameDuplicatePage: ConfigurationRenameDuplicatePage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationRenameDuplicatePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const duplicatePage = new ConfigurationRenameDuplicatePage(page, attempt);
    let prepareError: unknown;
    try {
      await duplicatePage.prepareCase();
      await duplicatePage.openOwnConfigurationFromList();
      await use(duplicatePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => duplicatePage.closeOpenRenameWizard(),
        () => duplicatePage.deleteCustomConfig(),
      ]);
    }
  },
});
