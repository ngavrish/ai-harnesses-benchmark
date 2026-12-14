import { ConfigurationProfileLinkPage } from '../pages/ConfigurationProfileLinkPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_PROFILE_LINK as data } from './configurationProfileLink.w6.js';

/**
 * Фикстура кейса AA-900647-001: до теста (Preconditions) входит техником A, создаёт свою Custom ECM-конфигурацию
 * и черновую копию профиля на ней и открывает вкладку "ECU PROFILES" конфигурации; после теста (Cleanup) удаляет
 * копию и конфигурацию.
 */
export const test = defineTest.extend<{
  configurationProfileLinkPage: ConfigurationProfileLinkPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён данных.
   */
  configurationProfileLinkPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const profileLinkPage = new ConfigurationProfileLinkPage(page, attempt);
    let prepareError: unknown;
    try {
      await profileLinkPage.prepareProfileLinkCase();
      await use(profileLinkPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => profileLinkPage.deleteCaseCopy(),
        () => profileLinkPage.deleteCustomConfig(),
      ]);
    }
  },
});
