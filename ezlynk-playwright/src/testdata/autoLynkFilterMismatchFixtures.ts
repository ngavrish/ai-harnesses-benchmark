import { AutoLynkFilterMismatchPage } from '../pages/AutoLynkFilterMismatchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900892-001: вход техником A и QUEUE без фильтров и поиска до теста;
 * очистка поиска и выключение "Agent SN" после теста.
 */
export const test = defineTest.extend<{ autoLynkFilterMismatchPage: AutoLynkFilterMismatchPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkFilterMismatchPage: async ({ page, browser }, use) => {
    const autoLynkFilterMismatchPage = new AutoLynkFilterMismatchPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkFilterMismatchPage.prepareCase();
      await use(autoLynkFilterMismatchPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkFilterMismatchPage.cleanUpCase(),
      ]);
    }
  },
});
