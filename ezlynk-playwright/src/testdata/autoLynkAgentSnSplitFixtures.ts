import { AutoLynkAgentSnSplitPage } from '../pages/AutoLynkAgentSnSplitPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900901-001: вход техником A и вкладка QUEUE до теста;
 * закрытие визарда "Add lynk" без покупки после теста.
 */
export const test = defineTest.extend<{ autoLynkAgentSnSplitPage: AutoLynkAgentSnSplitPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkAgentSnSplitPage: async ({ page, browser }, use) => {
    const autoLynkAgentSnSplitPage = new AutoLynkAgentSnSplitPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkAgentSnSplitPage.prepareCase();
      await use(autoLynkAgentSnSplitPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkAgentSnSplitPage.cleanUpCase(),
      ]);
    }
  },
});
