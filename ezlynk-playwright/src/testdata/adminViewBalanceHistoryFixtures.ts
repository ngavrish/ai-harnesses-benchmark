import { AdminViewBalanceHistoryPage } from '../pages/AdminViewBalanceHistoryPage.js';
import { AdminViewBalanceHistoryTechnician } from '../pages/AdminViewBalanceHistoryTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_VIEW_BALANCE_HISTORY as data } from './adminViewBalanceHistory.js';

/**
 * Фикстура кейса AA-901147-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, затем входит администратором и открывает раздел "Technician"
 * результатов поиска; после теста (Cleanup) возвращается на страницу результатов поиска.
 */
export const test = defineTest.extend<{
  adminViewBalanceHistoryPage: AdminViewBalanceHistoryPage;
}>({
  /**
   * Готовит раздел "Technician" с техником кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  adminViewBalanceHistoryPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new AdminViewBalanceHistoryTechnician(
      await technicianContext.newPage(),
      data.readEnv('WEB_BASE_URL'),
    );
    let technicianEmail: string;
    try {
      technicianEmail = await technician.selectTechnicianEmail();
    } finally {
      await technician.cleanCase();
      await technicianContext.close();
    }
    const admin = new AdminViewBalanceHistoryPage(page, technicianEmail);
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
