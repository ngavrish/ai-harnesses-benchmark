import { EmployeeInvitationAcceptPage } from '../pages/EmployeeInvitationAcceptPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_INVITATION_ACCEPT as data } from './employeeInvitationAccept.js';

/**
 * Фикстура кейса AA-900037-001: до теста (Preconditions) регистрирует техника и пригласившую компанию,
 * приглашает техника эмплои и открывает "Customers" техника; после теста (Cleanup) удаляет эмплои
 * в сессии компании и письма кейса.
 */
export const test = defineTest.extend<{
  employeeInvitationAcceptPage: EmployeeInvitationAcceptPage;
}>({
  /**
   * Готовит страницу "Customers" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации и приглашение.
   */
  employeeInvitationAcceptPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const acceptPage = new EmployeeInvitationAcceptPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await acceptPage.prepareCase();
      await use(acceptPage);
    } finally {
      await acceptPage.cleanUpCase();
    }
  },
});
