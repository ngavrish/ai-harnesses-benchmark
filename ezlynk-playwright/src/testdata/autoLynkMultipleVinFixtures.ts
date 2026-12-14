import { AutoLynkMultipleVinPage } from '../pages/AutoLynkMultipleVinPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900905-001: вход техником A и QUEUE без VIN 1/VIN 2 до теста;
 * закрытие визарда "Add lynk" без покупки после теста.
 */
export const test = defineTest.extend<{ autoLynkMultipleVinPage: AutoLynkMultipleVinPage }>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkMultipleVinPage: async ({ page, browser }, use) => {
    const autoLynkMultipleVinPage = new AutoLynkMultipleVinPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkMultipleVinPage.prepareCase();
      await use(autoLynkMultipleVinPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkMultipleVinPage.cleanUpCase(),
      ]);
    }
  },
});
