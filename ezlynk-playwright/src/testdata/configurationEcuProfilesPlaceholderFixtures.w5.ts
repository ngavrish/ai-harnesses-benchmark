import { ConfigurationEcuProfilesPlaceholderPage } from '../pages/ConfigurationEcuProfilesPlaceholderPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { CONFIGURATION_ECU_PROFILES_PLACEHOLDER as data } from './configurationEcuProfilesPlaceholder.w5.js';

/**
 * Фикстура кейса AA-900648-001: до теста (Preconditions) вход техником A и своя Custom ECM
 * конфигурация "AA-900648 config …" на вкладке MAIN INFO; после теста (Cleanup) конфигурация удаляется.
 */
export const test = defineTest.extend<{
  configurationEcuProfilesPlaceholderPage: ConfigurationEcuProfilesPlaceholderPage;
}>({
  /**
   * Готовит конфигурацию кейса техника A и удаляет её после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора и увеличенный срок для медленного стенда.
   */
  configurationEcuProfilesPlaceholderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const configurationEcuProfilesPlaceholderPage = new ConfigurationEcuProfilesPlaceholderPage(
      page,
      testInfo.repeatEachIndex,
    );
    try {
      await configurationEcuProfilesPlaceholderPage.prepareEcuProfilesPlaceholderCase();
      await use(configurationEcuProfilesPlaceholderPage);
    } finally {
      // Cleanup: только созданная этим прогоном конфигурация удаляется по id на её странице
      // (3dot → "Delete" → подтверждение).
      await configurationEcuProfilesPlaceholderPage.deleteOwnConfig();
    }
  },
});
