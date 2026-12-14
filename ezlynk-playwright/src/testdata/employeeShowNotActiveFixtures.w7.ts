import { EmployeeShowNotActivePage } from '../pages/EmployeeShowNotActivePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_SHOW_NOT_ACTIVE as data } from './employeeShowNotActive.w7.js';

/**
 * Фикстура кейса AA-900796-001: до теста (Preconditions) входит техником A, готовит эмплои кейса
 * "AA-900796 inactive" со статусом "Not active" и снимает "Show not active"; после теста (Cleanup)
 * удаляет своего эмплои и письма ему и оставляет чекбокс "Show not active" снятым.
 */
export const test = defineTest.extend<{ employeeShowNotActivePage: EmployeeShowNotActivePage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeShowNotActivePage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const attempt = info.repeatEachIndex + info.retry * 100;
    const employeesPage = new EmployeeShowNotActivePage(
      page,
      browser,
      data.buildEmployeeEmail(attempt),
    );
    let prepareError: unknown;
    try {
      await employeesPage.prepareCase();
      await use(employeesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => employeesPage.deleteCaseEmployee(),
        () => employeesPage.deleteInviteMails(),
      ]);
    }
  },
});
