import { ConfigurationReplaceWizardPage } from '../pages/ConfigurationReplaceWizardPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_REPLACE_WIZARD as data } from './configurationReplaceWizard.w6.js';

/**
 * Фикстура кейса AA-900650-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию, открывает её страницу и фиксирует признак "Don't show this again";
 * после теста (Cleanup) закрывает визард замены без сохранения и удаляет свою конфигурацию.
 */
export const test = defineTest.extend<{
  configurationReplaceWizardPage: ConfigurationReplaceWizardPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationReplaceWizardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const wizardPage = new ConfigurationReplaceWizardPage(page, attempt);
    let prepareError: unknown;
    try {
      await wizardPage.prepareCase();
      await wizardPage.openConfigurationPage(wizardPage.customConfigName);
      await wizardPage.readDisclaimerAccepted(wizardPage.customConfigName);
      await use(wizardPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => wizardPage.closeOpenReplaceWindows(),
        () => wizardPage.deleteCustomConfig(),
      ]);
    }
  },
});
