import { AdminSupportInvitePage } from '../pages/AdminSupportInvitePage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { ADMIN_SUPPORT_INVITE as data } from './adminSupportInvite.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901204-001: до теста (Preconditions) входит администратором и открывает
 * "Manage Support Personnel"; после теста (Cleanup) удаляет приглашённого сотрудника и письмо.
 */
export const test = defineTest.extend<{ adminSupportInvitePage: AdminSupportInvitePage }>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для Email).
   */
  adminSupportInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const invitePage = new AdminSupportInvitePage(
      page,
      data.readEnv('WEB_BASE_URL'),
      info.repeatEachIndex + info.retry * 100,
    );
    let caseError: unknown;
    try {
      await invitePage.prepareCase();
      await use(invitePage);
    } catch (error) {
      caseError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (caseError) throw caseError;
        },
        () => invitePage.cleanUpCase(),
      ]);
    }
  },
});
