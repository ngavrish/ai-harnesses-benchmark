import { EmployeeInviteShownPhoneMailPage } from '../pages/EmployeeInviteShownPhoneMailPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { EMPLOYEE_INVITE_SHOWN_PHONE_MAIL as data } from './employeeInviteShownPhoneMail.w5.js';

/**
 * Фикстура кейса AA-900108-001: до теста (Preconditions) готовит подтверждённого техника
 * с включённым "Display phone in emails" и открывает "Manage Employees"; после теста (Cleanup)
 * удаляет приглашение опцией "Delete invite" и письма приглашаемому из ящика.
 */
export const test = defineTest.extend<{
  employeeInviteShownPhoneMailPage: EmployeeInviteShownPhoneMailPage;
}>({
  /**
   * Готовит страницу Manage Employees техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письма.
   */
  employeeInviteShownPhoneMailPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeeInviteShownPhoneMailPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await employeesPage.prepareCase();
      await use(employeesPage);
    } finally {
      await employeesPage.cleanUp();
    }
  },
});
