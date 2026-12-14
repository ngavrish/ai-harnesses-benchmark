import { AutoLynkPlanSelectPage } from '../pages/AutoLynkPlanSelectPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900898-001: вход техником A и вкладка QUEUE до теста;
 * закрытие визарда "Add lynk" без покупки после теста.
 */
export const test = defineTest.extend<{ autoLynkPlanSelectPage: AutoLynkPlanSelectPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkPlanSelectPage: async ({ page, browser }, use) => {
    const autoLynkPlanSelectPage = new AutoLynkPlanSelectPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkPlanSelectPage.prepareCase();
      await use(autoLynkPlanSelectPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkPlanSelectPage.cleanUpCase(),
      ]);
    }
  },
});
