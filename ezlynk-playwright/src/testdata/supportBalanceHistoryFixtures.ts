import { SupportBalanceHistoryPage } from '../pages/SupportBalanceHistoryPage.js';
import { SupportBalanceHistoryTechnician } from '../pages/SupportBalanceHistoryTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { SUPPORT_BALANCE_HISTORY as data } from './supportBalanceHistory.js';

/**
 * Фикстура кейса AA-901363-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, затем входит сотрудником поддержки и открывает раздел
 * "Technician" результатов поиска; после подготовки удаляет письма подтверждения техника.
 * Cleanup кейса не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{
  supportBalanceHistoryPage: SupportBalanceHistoryPage;
}>({
  /**
   * Готовит раздел "Technician" с техником кейса.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  supportBalanceHistoryPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new SupportBalanceHistoryTechnician(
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
    const support = new SupportBalanceHistoryPage(page, technicianEmail);
    await support.prepareCase();
    await use(support);
  },
});
