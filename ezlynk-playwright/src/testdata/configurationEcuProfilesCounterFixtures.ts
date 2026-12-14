import { ConfigurationEcuProfilesCounterPage } from '../pages/ConfigurationEcuProfilesCounterPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIGURATION_ECU_PROFILES_COUNTER as data } from './configurationEcuProfilesCounter.js';

/**
 * Фикстура кейса AA-900644-001: до теста (Preconditions) входит техником A и открывает страницу конфигурации
 * "Ford 2011-2012 6.7L PK/CC - Engine_081423". Cleanup не нужен: тест ничего не изменяет.
 */
export const test = defineTest.extend<{
  configurationEcuProfilesCounterPage: ConfigurationEcuProfilesCounterPage;
}>({
  /**
   * Готовит стартовую страницу кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста.
   */
  configurationEcuProfilesCounterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const counterPage = new ConfigurationEcuProfilesCounterPage(page);
    await counterPage.prepareCounterCase();
    await use(counterPage);
  },
});
