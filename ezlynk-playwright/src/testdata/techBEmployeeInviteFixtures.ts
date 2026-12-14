import { TechBEmployeeInvitePage } from '../pages/TechBEmployeeInvitePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { TECH_B_EMPLOYEE_INVITE as data } from './techBEmployeeInvite.js';

/**
 * Фикстура кейса AA-900807-001: до теста (Preconditions) входит техником A и открывает "Manage Employees"
 * без приглашения на Email техника B и без писем-приглашений ему; после теста (Cleanup) удаляет приглашение
 * ("Delete invite" → "Delete") и письмо из ящика техника B.
 */
export const test = defineTest.extend<{ techBEmployeeInvitePage: TechBEmployeeInvitePage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письмо.
   */
  techBEmployeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new TechBEmployeeInvitePage(page);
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
