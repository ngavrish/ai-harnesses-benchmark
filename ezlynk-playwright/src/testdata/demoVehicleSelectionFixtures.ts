import { DemoVehicleSelectionPage } from '../pages/DemoVehicleSelectionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900452-001: вход техником A и пустая страница "ECU EDITOR" перед тестом;
 * закрытие визарда demo-профиля без создания профиля после теста.
 */
export const test = defineTest.extend<{ demoVehiclePage: DemoVehicleSelectionPage }>({
  /**
   * Готовит страницу ECU Editor и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  demoVehiclePage: async ({ page }, use) => {
    const demoVehiclePage = new DemoVehicleSelectionPage(page);
    let prepareError: unknown;
    try {
      await demoVehiclePage.prepareCase();
      await use(demoVehiclePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoVehiclePage.closeWizard(),
      ]);
    }
  },
});
