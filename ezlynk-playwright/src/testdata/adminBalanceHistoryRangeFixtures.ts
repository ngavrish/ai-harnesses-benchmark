import { AdminBalanceHistoryRangePage } from '../pages/AdminBalanceHistoryRangePage.js';
import { AdminBalanceHistoryRangeTechnician } from '../pages/AdminBalanceHistoryRangeTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_VIEW_BALANCE_HISTORY as shared } from './adminViewBalanceHistory.js';

/**
 * Фикстура кейса AA-901148-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, входит администратором и открывает историю баланса техника;
 * после теста (Cleanup) закрывает календарь и возвращается на страницу результатов поиска.
 */
export const test = defineTest.extend<{
  adminBalanceHistoryRangePage: AdminBalanceHistoryRangePage;
}>({
  /**
   * Открывает историю баланса техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  adminBalanceHistoryRangePage: async ({ browser, page }, use, info) => {
    info.setTimeout(shared.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new AdminBalanceHistoryRangeTechnician(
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
    const admin = new AdminBalanceHistoryRangePage(page, technicianEmail);
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
