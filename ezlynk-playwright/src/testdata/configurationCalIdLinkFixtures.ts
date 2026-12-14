import { ConfigurationCalIdLinkPage } from '../pages/ConfigurationCalIdLinkPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_CAL_ID_LINK as data } from './configurationCalIdLink.js';

/**
 * Фикстура кейса AA-900642-001: до теста (Preconditions) входит техником A, создаёт свои Custom ECM и
 * Extended ECM конфигурации, снимает у них связь с Cal ID кейса и открывает "MAIN INFO" custom-конфигурации;
 * после теста (Cleanup) закрывает визард, если он открыт, и удаляет свои конфигурации.
 */
export const test = defineTest.extend<{
  configurationCalIdLinkPage: ConfigurationCalIdLinkPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён своих конфигураций.
   */
  configurationCalIdLinkPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const linkPage = new ConfigurationCalIdLinkPage(page, attempt);
    let prepareError: unknown;
    try {
      await linkPage.prepareCase();
      await use(linkPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => linkPage.closeLinkWizard(),
        () => linkPage.deleteExtendedConfig(),
        () => linkPage.deleteCustomConfig(),
      ]);
    }
  },
});
