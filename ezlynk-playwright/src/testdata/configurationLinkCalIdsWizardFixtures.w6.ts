import { ConfigurationLinkCalIdsWizardPage } from '../pages/ConfigurationLinkCalIdsWizardPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_LINK_CAL_IDS_WIZARD as data } from './configurationLinkCalIdsWizard.w6.js';

/**
 * Фикстура кейса AA-900638-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и открывает её вкладку "MAIN INFO"; после теста (Cleanup) закрывает визард
 * без изменения связей и удаляет конфигурацию.
 */
export const test = defineTest.extend<{
  configurationLinkCalIdsWizardPage: ConfigurationLinkCalIdsWizardPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имени конфигурации.
   */
  configurationLinkCalIdsWizardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const wizardPage = new ConfigurationLinkCalIdsWizardPage(page, attempt);
    let prepareError: unknown;
    try {
      await wizardPage.prepareCase();
      await wizardPage.openCustomConfigMainInfo();
      await use(wizardPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => wizardPage.closeWizard(),
        () => wizardPage.deleteCustomConfig(),
      ]);
    }
  },
});
