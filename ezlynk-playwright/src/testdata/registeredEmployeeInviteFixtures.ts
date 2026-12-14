import { RegisteredEmployeeInvitePage } from '../pages/RegisteredEmployeeInvitePage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { REGISTERED_EMPLOYEE_INVITE as data } from './registeredEmployeeInvite.js';

/**
 * Фикстура кейса AA-900805-001: до теста (Preconditions) входит техником A, приглашает эмплои прогона,
 * эмплои в отдельном браузере принимает приглашение (статус "Active"), запоминаются письма в ящике;
 * после теста (Cleanup) закрывает окно "INVITE EMPLOYEE" кнопкой "Cancel", удаляет эмплои прогона
 * и его письма, закрывает браузер эмплои.
 */
export const test = defineTest.extend<{
  registeredEmployeeInvitePage: RegisteredEmployeeInvitePage;
}>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер для отдельного контекста эмплои.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  registeredEmployeeInvitePage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeeContext = await browser.newContext();
    const employeePage = await employeeContext.newPage();
    const employeesPage = new RegisteredEmployeeInvitePage(
      page,
      employeePage,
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
        () => employeeContext.close(),
      ]);
    }
  },
});
