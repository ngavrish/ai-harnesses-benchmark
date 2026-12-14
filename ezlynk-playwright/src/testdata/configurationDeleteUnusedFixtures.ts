import { ConfigurationDeleteUnusedPage } from '../pages/ConfigurationDeleteUnusedPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_DELETE_UNUSED as data } from './configurationDeleteUnused.js';

/**
 * Фикстура кейса AA-900665-001: страница своей custom ECM-конфигурации техника A, которую не используют
 * профили, шары и копии. Cleanup: удалить конфигурацию кейса, если сценарий её не удалил.
 */
export const test = defineTest.extend<{
  configurationDeleteUnusedPage: ConfigurationDeleteUnusedPage;
}>({
  /**
   * Выполняет Preconditions, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей конфигурации.
   * @param testInfo — Данные теста: таймаут и номер повтора в имени конфигурации.
   */
  configurationDeleteUnusedPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const configurationDeleteUnusedPage = new ConfigurationDeleteUnusedPage(
      page,
      testInfo.repeatEachIndex,
    );
    let failure: unknown;
    try {
      await configurationDeleteUnusedPage.prepareCase();
      await use(configurationDeleteUnusedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => configurationDeleteUnusedPage.cleanUpDeleteCase(),
      ]);
    }
  },
});
