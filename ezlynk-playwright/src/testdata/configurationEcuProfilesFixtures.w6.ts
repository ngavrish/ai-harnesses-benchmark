import { ConfigurationEcuProfilesPage } from '../pages/ConfigurationEcuProfilesPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_ECU_PROFILES as data } from './configurationEcuProfiles.w6.js';

/**
 * Фикстура кейса AA-900643-001: до теста (Preconditions) входит техником A, создаёт свою Custom ECM-конфигурацию
 * и черновую копию профиля на ней и открывает "MAIN INFO" конфигурации; после теста (Cleanup) удаляет копию
 * и конфигурацию.
 */
export const test = defineTest.extend<{
  configurationEcuProfilesPage: ConfigurationEcuProfilesPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён данных.
   */
  configurationEcuProfilesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const ecuProfilesPage = new ConfigurationEcuProfilesPage(page, attempt);
    let prepareError: unknown;
    try {
      await ecuProfilesPage.prepareEcuProfilesCase();
      await use(ecuProfilesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => ecuProfilesPage.deleteCaseCopy(),
        () => ecuProfilesPage.deleteCustomConfig(),
      ]);
    }
  },
});
