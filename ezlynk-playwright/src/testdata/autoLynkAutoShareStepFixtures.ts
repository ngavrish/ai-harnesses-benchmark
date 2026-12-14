import { AutoLynkAutoShareStepPage } from '../pages/AutoLynkAutoShareStepPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900908-001: вход техником A и QUEUE без VIN кейса до теста;
 * закрытие визарда "Add lynk" без покупки после теста.
 */
export const test = defineTest.extend<{ autoLynkAutoShareStepPage: AutoLynkAutoShareStepPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkAutoShareStepPage: async ({ page, browser }, use) => {
    const autoLynkAutoShareStepPage = new AutoLynkAutoShareStepPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkAutoShareStepPage.prepareCase();
      await use(autoLynkAutoShareStepPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkAutoShareStepPage.cleanUpCase(),
      ]);
    }
  },
});
