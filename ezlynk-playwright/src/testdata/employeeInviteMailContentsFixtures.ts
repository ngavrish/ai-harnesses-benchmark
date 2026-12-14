import { EmployeeInviteMailContentsPage } from '../pages/EmployeeInviteMailContentsPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { EMPLOYEE_INVITE_MAIL_CONTENTS as data } from './employeeInviteMailContents.js';

/**
 * Фикстура кейса AA-900103-001: до теста (Preconditions) готовит подтверждённого техника
 * с включённым "Display phone in emails" и открывает "Manage Employees"; после теста (Cleanup)
 * удаляет приглашение опцией "Delete invite" и письма приглашаемому из ящика.
 */
export const test = defineTest.extend<{
  employeeInviteMailContentsPage: EmployeeInviteMailContentsPage;
}>({
  /**
   * Готовит страницу Manage Employees техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письма.
   */
  employeeInviteMailContentsPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeeInviteMailContentsPage(
      page,
      data.readEnv('WEB_BASE_URL'),
      browser,
    );
    try {
      await employeesPage.prepareCase();
      await use(employeesPage);
    } finally {
      await employeesPage.cleanUp();
    }
  },
});
