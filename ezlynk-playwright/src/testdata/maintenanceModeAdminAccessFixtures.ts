import { MaintenanceModeAdminAccessPage } from '../pages/MaintenanceModeAdminAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { MAINTENANCE_MODE_ADMIN_ACCESS as data } from './maintenanceModeAdminAccess.js';

/**
 * Фикстура кейса AA-901212-001: Preconditions (администратор в двух сессиях на "Maintenance Mode",
 * режим выключен) до теста и Cleanup (выключение режима из первой сессии) после него,
 * в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{
  maintenanceModeAdminAccessPage: MaintenanceModeAdminAccessPage;
}>({
  /**
   * Готовит две сессии администратора на "Maintenance Mode"; после теста выключает режим
   * и закрывает вторую сессию.
   * @param fixtures — Браузерная страница первой сессии и браузер для второй.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  maintenanceModeAdminAccessPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const casePage = new MaintenanceModeAdminAccessPage(page);
    let prepareError: unknown;
    try {
      await casePage.prepareCase(browser);
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.disableMaintenanceMode(),
        () => casePage.closeSecondSession(),
      ]);
    }
  },
});
