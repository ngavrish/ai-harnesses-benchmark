import { OwnEmailEmployeeInvitePage } from '../pages/OwnEmailEmployeeInvitePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { OWN_EMAIL_EMPLOYEE_INVITE as data } from './ownEmailEmployeeInvite.w7.js';

/**
 * Фикстура кейса AA-900804-001: до теста (Preconditions) входит техником A, открывает "Manage Employees"
 * и запоминает письма о регистрации на Email техника A в ящике; после теста (Cleanup) закрывает окно
 * "INVITE EMPLOYEE" кнопкой "Cancel".
 */
export const test = defineTest.extend<{
  ownEmailEmployeeInvitePage: OwnEmailEmployeeInvitePage;
}>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на ожидание письма.
   */
  ownEmailEmployeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new OwnEmailEmployeeInvitePage(page);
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
      ]);
    }
  },
});
