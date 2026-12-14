import { UnusedEmailEmployeeInvitePage } from '../pages/UnusedEmailEmployeeInvitePage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { UNUSED_EMAIL_EMPLOYEE_INVITE as data } from './unusedEmailEmployeeInvite.js';

/**
 * Фикстура кейса AA-900812-001: до теста (Preconditions) входит техником A и открывает "Manage Employees"
 * без приглашения и писем приглашаемому; после теста (Cleanup) удаляет приглашение ("Delete invite")
 * и письма приглашаемому из ящика.
 */
export const test = defineTest.extend<{
  unusedEmailEmployeeInvitePage: UnusedEmailEmployeeInvitePage;
}>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста: таймаут и номер повтора для адреса приглашаемого.
   */
  unusedEmailEmployeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new UnusedEmailEmployeeInvitePage(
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
        () => employeesPage.deleteInvitation(),
        () => employeesPage.deleteInviteMails(),
      ]);
    }
  },
});
