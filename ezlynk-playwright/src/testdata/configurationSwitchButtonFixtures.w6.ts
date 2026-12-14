import { ConfigurationSwitchButtonPage } from '../pages/ConfigurationSwitchButtonPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_SWITCH_BUTTON as data } from './configurationSwitchButton.w6.js';

/**
 * Фикстура кейса AA-900646-001: до теста (Preconditions) входит техником A, создаёт свою Custom ECM-конфигурацию
 * и черновую копию профиля на ней и открывает вкладку "ECU PROFILES" default-конфигурации; после теста (Cleanup)
 * удаляет копию и конфигурацию.
 */
export const test = defineTest.extend<{
  configurationSwitchButtonPage: ConfigurationSwitchButtonPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён данных.
   */
  configurationSwitchButtonPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const switchButtonPage = new ConfigurationSwitchButtonPage(page, attempt);
    let prepareError: unknown;
    try {
      await switchButtonPage.prepareSwitchButtonCase();
      await use(switchButtonPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => switchButtonPage.deleteCaseCopy(),
        () => switchButtonPage.deleteCustomConfig(),
      ]);
    }
  },
});
