import { ConfigurationEcuProfilesSortPage } from '../pages/ConfigurationEcuProfilesSortPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_ECU_PROFILES_SORT as data } from './configurationEcuProfilesSort.js';

/**
 * Фикстура кейса AA-900645-001: техник A на вкладке "ECU PROFILES" конфигурации Ford с записанной
 * исходной сортировкой. Cleanup: нажимать записанный столбец, пока не вернётся записанное направление.
 */
export const test = defineTest.extend<{
  configurationEcuProfilesSortPage: ConfigurationEcuProfilesSortPage;
}>({
  /**
   * Выполняет Preconditions, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой "ECU PROFILES".
   * @param testInfo — Данные теста для таймаута.
   */
  configurationEcuProfilesSortPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sortPage = new ConfigurationEcuProfilesSortPage(page);
    let failure: unknown;
    try {
      await sortPage.prepareCase();
      await use(sortPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => sortPage.restoreSort(),
      ]);
    }
  },
});
