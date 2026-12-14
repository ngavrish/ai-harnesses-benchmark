import { AdminBalanceHistoryCsvPage } from '../pages/AdminBalanceHistoryCsvPage.js';
import { AdminBalanceHistoryCsvTechnician } from '../pages/AdminBalanceHistoryCsvTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_VIEW_BALANCE_HISTORY as shared } from './adminViewBalanceHistory.js';

/**
 * Фикстура кейса AA-901151-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, входит администратором, создаёт 8 транзакций и открывает историю
 * баланса техника за период 01.01.2021 – сегодня; после теста (Cleanup) удаляет скачанный отчёт.
 */
export const test = defineTest.extend<{
  adminBalanceHistoryCsvPage: AdminBalanceHistoryCsvPage;
}>({
  /**
   * Открывает историю баланса техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  adminBalanceHistoryCsvPage: async ({ browser, page }, use, info) => {
    info.setTimeout(shared.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new AdminBalanceHistoryCsvTechnician(
      await technicianContext.newPage(),
      shared.readEnv('WEB_BASE_URL'),
    );
    let technicianEmail: string;
    try {
      technicianEmail = await technician.selectTechnicianEmail();
    } finally {
      await technician.cleanCase();
      await technicianContext.close();
    }
    const admin = new AdminBalanceHistoryCsvPage(page, technicianEmail);
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
