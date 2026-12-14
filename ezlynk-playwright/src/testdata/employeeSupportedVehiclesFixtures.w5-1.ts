import { EmployeeSupportedVehiclesPage } from '../pages/EmployeeSupportedVehiclesPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_SUPPORTED_VEHICLES as data } from './employeeSupportedVehicles.w5.js';

/**
 * Фикстура кейса AA-901115-001: до теста (Preconditions) готовит эмплои техника A и входит им
 * на стартовую страницу "Customers"; после теста удаляет письма-приглашения кейса, если они отправлялись.
 */
export const test = defineTest.extend<{
  employeeSupportedVehiclesPage: EmployeeSupportedVehiclesPage;
}>({
  /**
   * Готовит стартовую страницу эмплои, выполняет уборку и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  employeeSupportedVehiclesPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeePage = new EmployeeSupportedVehiclesPage(page);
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
