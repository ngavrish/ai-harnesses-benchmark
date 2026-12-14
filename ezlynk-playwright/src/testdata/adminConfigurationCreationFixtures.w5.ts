import { AdminConfigurationCreationPage } from '../pages/AdminConfigurationCreationPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { ADMIN_CONFIGURATION_CREATION as data } from './adminConfigurationCreation.w5.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901175-001: вход администратором и вкладка "CONFIGURATIONS" до теста;
 * удаление конфигурации "AA-901175" с меткой прогона (Cleanup) после теста, даже при ошибке.
 */
export const test = defineTest.extend<{
  adminConfigurationCreationPage: AdminConfigurationCreationPage;
}>({
  /**
   * Готовит вкладку "CONFIGURATIONS" и после теста удаляет созданную конфигурацию.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличенного тайм-аута (создание идёт долго).
   */
  adminConfigurationCreationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const creationPage = new AdminConfigurationCreationPage(page);
    let prepareError: unknown;
    try {
      await creationPage.prepareCase();
      await use(creationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => creationPage.deleteCaseConfigurations(),
      ]);
    }
  },
});
