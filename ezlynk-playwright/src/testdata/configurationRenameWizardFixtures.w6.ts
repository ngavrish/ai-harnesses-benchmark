import { ConfigurationRenameWizardPage } from '../pages/ConfigurationRenameWizardPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_RENAME_WIZARD as data } from './configurationRenameWizard.w6.js';

/**
 * Фикстура кейса AA-900649-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её страницу; после теста (Cleanup) закрывает визард
 * переименования без сохранения и удаляет свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationRenameWizardPage: ConfigurationRenameWizardPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationRenameWizardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const wizardPage = new ConfigurationRenameWizardPage(page, attempt);
    let prepareError: unknown;
    try {
      await wizardPage.prepareCase();
      await wizardPage.openConfigurationPage(wizardPage.customConfigName);
      await use(wizardPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => wizardPage.closeOpenRenameWizard(),
        () => wizardPage.deleteCustomConfig(),
      ]);
    }
  },
});
