import { EmployeeReinviteValidationPage } from '../pages/EmployeeReinviteValidationPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_REINVITE_VALIDATION as data } from './employeeReinviteValidation.w5.js';

/**
 * Фикстура кейса AA-900814-001: до теста (Preconditions) входит техником A и создаёт Pending приглашение
 * на адрес прогона; после теста (Cleanup) закрывает окно "INVITE EMPLOYEE", удаляет приглашение
 * ("Delete invite" → "Delete") и письма-приглашения из ящика.
 */
export const test = defineTest.extend<{
  employeeReinviteValidationPage: EmployeeReinviteValidationPage;
}>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса приглашаемого).
   */
  employeeReinviteValidationPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeeReinviteValidationPage(
      page,
      info.repeatEachIndex + info.retry * 100,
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
