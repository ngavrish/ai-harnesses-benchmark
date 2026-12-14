import { ConfigurationFiltersPage } from '../pages/ConfigurationFiltersPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_FILTERS as data } from './configurationFilters.js';

/**
 * Фикстура кейса AA-900627-001: техник A на странице "Configurations" со сброшенными фильтрами и своей
 * custom ECM-конфигурацией. Cleanup: сбросить фильтр "Cal ID" и удалить конфигурацию кейса.
 */
export const test = defineTest.extend<{
  configurationFiltersPage: ConfigurationFiltersPage;
}>({
  /**
   * Выполняет Preconditions, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей "Configurations".
   * @param testInfo — Данные теста: таймаут и номер повтора в имени конфигурации.
   */
  configurationFiltersPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const configurationFiltersPage = new ConfigurationFiltersPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await configurationFiltersPage.prepareCase();
      await use(configurationFiltersPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => configurationFiltersPage.clearCalIdFilter(),
        () => configurationFiltersPage.cleanUpFiltersCase(),
      ]);
    }
  },
});
