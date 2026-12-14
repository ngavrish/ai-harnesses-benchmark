import { EmployeeInviteModalPage } from '../pages/EmployeeInviteModalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_INVITE_MODAL as data } from './employeeInviteModal.js';

/**
 * Фикстура кейса AA-900803-001: до теста (Preconditions) входит техником A и открывает "Manage Employees";
 * после теста (Cleanup) закрывает окно "INVITE EMPLOYEE" кнопкой "Cancel".
 */
export const test = defineTest.extend<{ employeeInviteModalPage: EmployeeInviteModalPage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  employeeInviteModalPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employees = new EmployeeInviteModalPage(page);
    try {
      await employees.prepareCase();
      await use(employees);
    } finally {
      await employees.closeInviteModal();
    }
  },
});
