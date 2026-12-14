import { AdminConfigurationReplacePage } from '../pages/AdminConfigurationReplacePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CONFIGURATION_REPLACE as data } from './adminConfigurationReplace.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901192-001: до теста — вход администратором, собственная конфигурация "AA-901192"
 * с меткой прогона, её страница и записанный исходный файл; после теста (Cleanup) — удаление всех
 * конфигураций с этим именем, даже при ошибке.
 */
export const test = defineTest.extend<{
  adminConfigurationReplacePage: AdminConfigurationReplacePage;
}>({
  /**
   * Готовит страницу конфигурации кейса и после теста удаляет созданные конфигурации.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличенного тайм-аута (создание и замена идут долго).
   */
  adminConfigurationReplacePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const replacePage = new AdminConfigurationReplacePage(page);
    let prepareError: unknown;
    try {
      await replacePage.prepareCase();
      await use(replacePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replacePage.deleteCaseConfigurations(),
      ]);
    }
  },
});
