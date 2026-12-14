import { EmployeeVehicleTabsPage } from '../pages/EmployeeVehicleTabsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_VEHICLE_TABS as data } from './employeeVehicleTabs.js';

/**
 * Фикстура кейса AA-901117-001: до теста (Preconditions) готовит эмплои техника A и входит им
 * на стартовую страницу "Customers"; после теста удаляет письма-приглашения кейса, если они отправлялись.
 */
export const test = defineTest.extend<{ employeeVehicleTabsPage: EmployeeVehicleTabsPage }>({
  /**
   * Готовит стартовую страницу эмплои, выполняет уборку и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  employeeVehicleTabsPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeePage = new EmployeeVehicleTabsPage(page);
    let prepareError: unknown;
    try {
      await employeePage.prepareCase();
      await use(employeePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => employeePage.cleanUpCase(),
      ]);
    }
  },
});
