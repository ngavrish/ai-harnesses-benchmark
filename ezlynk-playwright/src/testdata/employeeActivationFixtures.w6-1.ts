import { EmployeeActivationPage } from '../pages/EmployeeActivationPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_ACTIVATION as data } from './employeeActivation.w6.js';

/**
 * Фикстура кейса AA-900801-001: до теста (Preconditions) входит техником A, готовит эмплои кейса
 * со статусом "Not active" и устанавливает "Show not active"; после теста (Cleanup) возвращает статус
 * "Not active", устанавливает "Show not active", удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{ employeeActivationPage: EmployeeActivationPage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeActivationPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const attempt = info.repeatEachIndex + info.retry * 100;
    const employeesPage = new EmployeeActivationPage(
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
