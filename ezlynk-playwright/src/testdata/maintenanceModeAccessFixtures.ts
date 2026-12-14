import { MaintenanceModeAccessPage } from '../pages/MaintenanceModeAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { MAINTENANCE_MODE_ACCESS as data } from './maintenanceModeAccess.js';

/**
 * Фикстура кейса AA-901208-001: Preconditions до теста и Cleanup (выключение режима) после него,
 * в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ maintenanceModeAccessPage: MaintenanceModeAccessPage }>({
  /**
   * Готовит страницу "Maintenance Mode" администратора и сессию техника A на "Customers";
   * после теста выключает "Maintenance mode" и закрывает сессию техника.
   * @param fixtures — Браузерная страница администратора и браузер для второй сессии.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  maintenanceModeAccessPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const maintenancePage = new MaintenanceModeAccessPage(page);
    let prepareError: unknown;
    try {
      await maintenancePage.prepareCase(browser);
      await use(maintenancePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => maintenancePage.disableMaintenanceMode(),
        () => maintenancePage.closeTechnicianSession(),
      ]);
    }
  },
});
