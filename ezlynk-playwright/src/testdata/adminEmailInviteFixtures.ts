import { AdminEmailInvitePage } from '../pages/AdminEmailInvitePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_EMAIL_INVITE as data } from './adminEmailInvite.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900806-001: до теста (Preconditions) входит техником A и открывает "Manage Employees"
 * без приглашения и писем администратору; после теста (Cleanup) удаляет приглашение ("Delete invite" →
 * "Delete") и письма администратору из ящика.
 */
export const test = defineTest.extend<{ adminEmailInvitePage: AdminEmailInvitePage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письмо.
   */
  adminEmailInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new AdminEmailInvitePage(page);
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
