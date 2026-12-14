import { AutoLynkBackEditVinPage } from '../pages/AutoLynkBackEditVinPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900911-001: вход техником A и QUEUE без VIN кейса до теста;
 * закрытие визарда без покупки и удаление VIN из QUEUE (если появились) после теста.
 */
export const test = defineTest.extend<{
  autoLynkBackEditVinPage: AutoLynkBackEditVinPage;
}>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkBackEditVinPage: async ({ page, browser }, use) => {
    const autoLynkBackEditVinPage = new AutoLynkBackEditVinPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkBackEditVinPage.prepareCase();
      await use(autoLynkBackEditVinPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkBackEditVinPage.cleanUpCase(),
      ]);
    }
  },
});
