import { EmployeeDeactivationPage } from '../pages/EmployeeDeactivationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_DEACTIVATION as data } from './employeeDeactivation.js';

/**
 * Фикстура кейса AA-900800-001: до теста (Preconditions) входит техником A, готовит эмплои кейса
 * со статусом "Active" и снимает "Show not active"; после теста (Cleanup) устанавливает "Show not active",
 * возвращает статус "Active", снимает чекбокс, удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{ employeeDeactivationPage: EmployeeDeactivationPage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeDeactivationPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const attempt = info.repeatEachIndex + info.retry * 100;
    const employeesPage = new EmployeeDeactivationPage(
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
        () => employeesPage.cleanUpCase(),
        () => employeesPage.deleteInviteMails(),
      ]);
    }
  },
});
