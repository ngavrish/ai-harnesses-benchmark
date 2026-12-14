import { SupportPendingEmployeeColumnsPage } from '../pages/SupportPendingEmployeeColumnsPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_PENDING_EMPLOYEE_COLUMNS as data } from './supportPendingEmployeeColumns.js';

/**
 * Фикстура кейса AA-901200-001: до теста (Preconditions) входит администратором, приглашает
 * сотрудника поддержки (Access "Full") и открывает "Manage Support Personnel"; после теста
 * (Cleanup) удаляет приглашённого сотрудника и письмо-приглашение.
 */
export const test = defineTest.extend<{
  supportPendingEmployeeColumnsPage: SupportPendingEmployeeColumnsPage;
}>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для Email).
   */
  supportPendingEmployeeColumnsPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new SupportPendingEmployeeColumnsPage(
      page,
      data.readEnv('WEB_BASE_URL'),
      info.repeatEachIndex + info.retry * 100,
    );
    let caseError: unknown;
    try {
      await casePage.prepareCase();
      await use(casePage);
    } catch (error) {
      caseError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (caseError) throw caseError;
        },
        () => casePage.cleanUpCase(),
      ]);
    }
  },
});
