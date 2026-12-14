import { ConfigurationCreationPage } from '../pages/ConfigurationCreationPage.w2.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900631-001: вход техником A и открытие "Configurations" до теста;
 * закрытие визарда кнопкой "Cancel" после теста.
 */
export const test = defineTest.extend<{ configurationCreationPage: ConfigurationCreationPage }>({
  /**
   * Готовит страницу "Configurations" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  configurationCreationPage: async ({ page }, use) => {
    const configurationCreationPage = new ConfigurationCreationPage(page);
    let prepareError: unknown;
    try {
      await configurationCreationPage.prepareCase();
      await use(configurationCreationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configurationCreationPage.closeWizard(),
      ]);
    }
  },
});
