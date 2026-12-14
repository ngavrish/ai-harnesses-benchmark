import { EmployeePendingRowPage } from '../pages/EmployeePendingRowPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_PENDING_ROW as data } from './employeePendingRow.js';

/**
 * Фикстура кейса AA-900795-001: до теста (Preconditions) входит техником A, приглашает эмплои
 * "AA-900795 pending" на адрес с меткой прогона и оставляет открытой "Manage Employees"; после теста (Cleanup)
 * удаляет приглашение (3dot → "Delete invite" → "Delete") и письмо-приглашение из ящика.
 */
export const test = defineTest.extend<{ employeePendingRowPage: EmployeePendingRowPage }>({
  /**
   * Готовит Pending эмплои техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста: таймаут и номер попытки для нового адреса.
   */
  employeePendingRowPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeePendingRowPage(page, info.repeatEachIndex + info.retry * 100);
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
