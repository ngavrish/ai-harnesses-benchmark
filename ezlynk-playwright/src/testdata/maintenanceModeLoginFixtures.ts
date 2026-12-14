import { MaintenanceModeLoginPage } from '../pages/MaintenanceModeLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { MAINTENANCE_MODE_LOGIN as data } from './maintenanceModeLogin.js';

/**
 * Фикстура кейса AA-901213-001: Preconditions до теста и Cleanup (выключение режима той же
 * сессией администратора, закрытие браузеров) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ maintenanceModeLoginPage: MaintenanceModeLoginPage }>({
  /**
   * Готовит страницу "Maintenance Mode", кастомера без разрешения и формы входа во втором браузере;
   * после теста выключает "Maintenance mode" и закрывает браузеры.
   * @param fixtures — Браузерная страница администратора и браузер для остальных сессий.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  maintenanceModeLoginPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginPage = new MaintenanceModeLoginPage(page);
    let prepareError: unknown;
    try {
      await loginPage.prepareCase(browser);
      await use(loginPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => loginPage.disableMaintenanceMode(),
        () => loginPage.closeLoginSessions(),
      ]);
    }
  },
});
