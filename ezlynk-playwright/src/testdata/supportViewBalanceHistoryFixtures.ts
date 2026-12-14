import { SupportViewBalanceHistoryPage } from '../pages/SupportViewBalanceHistoryPage.js';
import { SupportViewBalanceHistoryTechnician } from '../pages/SupportViewBalanceHistoryTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { SUPPORT_VIEW_BALANCE_HISTORY as data } from './supportViewBalanceHistory.js';

/**
 * Фикстура кейса AA-901362-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, затем входит сотрудником поддержки и открывает результаты
 * глобального поиска техника; после теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения.
 */
export const test = defineTest.extend<{
  supportViewBalanceHistoryPage: SupportViewBalanceHistoryPage;
}>({
  /**
   * Готовит результаты поиска техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  supportViewBalanceHistoryPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new SupportViewBalanceHistoryTechnician(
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
    const search = new SupportViewBalanceHistoryPage(page, technicianEmail);
    try {
      await search.prepareCase();
      await use(search);
    } finally {
      await search.cleanUpCase();
    }
  },
});
