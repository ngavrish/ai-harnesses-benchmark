import { ResendEmployeeInvitePage } from '../pages/ResendEmployeeInvitePage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { RESEND_EMPLOYEE_INVITE as data } from './resendEmployeeInvite.w5.js';

/**
 * Фикстура кейса AA-900813-001: до теста (Preconditions) входит техником A, создаёт Pending приглашение
 * эмплои прогона и дожидается первого письма-приглашения; после теста (Cleanup) удаляет приглашение
 * ("Delete invite" → "Delete") и письма-приглашения из ящика.
 */
export const test = defineTest.extend<{
  resendEmployeeInvitePage: ResendEmployeeInvitePage;
}>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса приглашаемого).
   */
  resendEmployeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new ResendEmployeeInvitePage(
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
        () => employeesPage.cleanUpCase(),
        () => employeesPage.deleteInviteMails(),
      ]);
    }
  },
});
