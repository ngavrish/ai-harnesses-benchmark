import { SupportBalanceHistoryCsvPage } from '../pages/SupportBalanceHistoryCsvPage.js';
import { SupportBalanceHistoryCsvTechnician } from '../pages/SupportBalanceHistoryCsvTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_BALANCE_HISTORY_CSV as data } from './supportBalanceHistoryCsv.js';

/**
 * Фикстура кейса AA-901366-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, затем входит сотрудником поддержки и открывает историю баланса
 * техника; после теста (Cleanup) удаляет скачанный файл.
 */
export const test = defineTest.extend<{
  supportBalanceHistoryCsvPage: SupportBalanceHistoryCsvPage;
}>({
  /**
   * Готовит страницу истории баланса техника, после теста удаляет скачанные файлы.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  supportBalanceHistoryCsvPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new SupportBalanceHistoryCsvTechnician(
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
    const support = new SupportBalanceHistoryCsvPage(page, technicianEmail);
    let testError: unknown;
    try {
      await support.prepareCase();
      await use(support);
    } catch (error) {
      testError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (testError) throw testError;
        },
        () => support.clearDownloadedFiles(),
      ]);
    }
  },
});
