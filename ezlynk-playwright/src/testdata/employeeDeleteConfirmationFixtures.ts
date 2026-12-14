import { EmployeeDeleteConfirmationPage } from '../pages/EmployeeDeleteConfirmationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_DELETE_CONFIRMATION as data } from './employeeDeleteConfirmation.js';

/**
 * Фикстура кейса AA-900797-001: до теста (Preconditions) готовит Pending и Active эмплои техника A
 * и открывает "Manage Employees"; после теста (Cleanup) удаляет оставшиеся строки эмплои кейса и письма.
 */
export const test = defineTest.extend<{
  employeeDeleteConfirmationPage: EmployeeDeleteConfirmationPage;
}>({
  /**
   * Готовит эмплои кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашения и письмо.
   */
  employeeDeleteConfirmationPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employees = new EmployeeDeleteConfirmationPage(page);
    try {
      await employees.prepareCase();
      await use(employees);
    } finally {
      await employees.cleanUpCase();
    }
  },
});
