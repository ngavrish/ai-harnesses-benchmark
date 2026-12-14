import { ConfigurationCalIdUnlinkPage } from '../pages/ConfigurationCalIdUnlinkPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_CAL_ID_UNLINK as data } from './configurationCalIdUnlink.js';

/**
 * Фикстура кейса AA-900641-001: до теста (Preconditions) входит техником A, создаёт свои Custom ECM и
 * Extended ECM конфигурации, связанные с Cal ID кейса, и открывает "MAIN INFO" custom-конфигурации;
 * после теста (Cleanup) закрывает визард, если он открыт, и удаляет свои конфигурации.
 */
export const test = defineTest.extend<{
  configurationCalIdUnlinkPage: ConfigurationCalIdUnlinkPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён своих конфигураций.
   */
  configurationCalIdUnlinkPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const unlinkPage = new ConfigurationCalIdUnlinkPage(page, attempt);
    let prepareError: unknown;
    try {
      await unlinkPage.prepareCase();
      await unlinkPage.openOwnConfigMainInfo('custom');
      await use(unlinkPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => unlinkPage.closeLinkWizard(),
        () => unlinkPage.deleteExtendedConfig(),
        () => unlinkPage.deleteCustomConfig(),
      ]);
    }
  },
});
