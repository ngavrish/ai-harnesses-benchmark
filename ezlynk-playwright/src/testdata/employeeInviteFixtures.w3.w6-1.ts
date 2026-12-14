import { EmployeeInvitePage } from '../pages/EmployeeInvitePage.w3.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_INVITE as data } from './employeeInvite.w5.js';

/**
 * Фикстура кейса AA-900812-001: до теста (Preconditions) входит техником A и открывает "Manage Employees"
 * без приглашения и писем приглашаемому; после теста (Cleanup) удаляет приглашение ("Delete invite")
 * и письма приглашаемому из ящика.
 */
export const test = defineTest.extend<{ employeeInvitePage: EmployeeInvitePage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письмо.
   */
  employeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeeInvitePage(page);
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
        () => employeesPage.deleteInvitation(),
        () => employeesPage.deleteInviteMails(),
      ]);
    }
  },
});
