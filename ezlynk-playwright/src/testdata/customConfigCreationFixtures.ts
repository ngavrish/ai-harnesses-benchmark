import { CustomConfigCreationPage } from '../pages/CustomConfigCreationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CUSTOM_CONFIG_CREATION as data } from './customConfigCreation.js';

/**
 * Фикстура кейса AA-900653-001: техник A на странице "Configurations".
 * Cleanup: удалить custom-конфигурации ECM и TCM кейса (по точному run-имени).
 */
export const test = defineTest.extend<{
  customConfigCreationPage: CustomConfigCreationPage;
}>({
  /**
   * Выполняет Preconditions, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей "Configurations".
   * @param testInfo — Данные теста: таймаут и номер повтора в именах конфигураций.
   */
  customConfigCreationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const customConfigCreationPage = new CustomConfigCreationPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await customConfigCreationPage.prepareCase();
      await use(customConfigCreationPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => customConfigCreationPage.cleanUpCreationCase(),
      ]);
    }
  },
});
