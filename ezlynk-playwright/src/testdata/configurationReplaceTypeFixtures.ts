import { ConfigurationReplaceTypePage } from '../pages/ConfigurationReplaceTypePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_REPLACE_TYPE as data } from './configurationReplaceType.js';

/**
 * Фикстура кейса AA-900657-001: страница своей Custom ECM-конфигурации техника A, которую использует
 * profile_1. Cleanup: закрыть визард замены без сохранения, удалить profile_1 и конфигурацию кейса.
 */
export const test = defineTest.extend<{
  configurationReplaceTypePage: ConfigurationReplaceTypePage;
}>({
  /**
   * Выполняет Preconditions, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей конфигурации.
   * @param testInfo — Данные теста: таймаут и номер повтора в именах данных кейса.
   */
  configurationReplaceTypePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const configurationReplaceTypePage = new ConfigurationReplaceTypePage(
      page,
      testInfo.repeatEachIndex,
    );
    let failure: unknown;
    try {
      await configurationReplaceTypePage.prepareCase();
      await use(configurationReplaceTypePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => configurationReplaceTypePage.cleanUpReplaceCase(),
      ]);
    }
  },
});
