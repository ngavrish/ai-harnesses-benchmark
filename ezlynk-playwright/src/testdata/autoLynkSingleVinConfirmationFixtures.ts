import { AutoLynkSingleVinConfirmationPage } from '../pages/AutoLynkSingleVinConfirmationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900904-001: вход техником A и QUEUE без VIN кейса до теста;
 * закрытие визарда без покупки и удаление VIN из QUEUE (если появился) после теста.
 */
export const test = defineTest.extend<{
  autoLynkSingleVinConfirmationPage: AutoLynkSingleVinConfirmationPage;
}>({
  /**
   * Готовит вкладку QUEUE и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkSingleVinConfirmationPage: async ({ page, browser }, use) => {
    const autoLynkSingleVinConfirmationPage = new AutoLynkSingleVinConfirmationPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkSingleVinConfirmationPage.prepareCase();
      await use(autoLynkSingleVinConfirmationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkSingleVinConfirmationPage.cleanUpCase(),
      ]);
    }
  },
});
