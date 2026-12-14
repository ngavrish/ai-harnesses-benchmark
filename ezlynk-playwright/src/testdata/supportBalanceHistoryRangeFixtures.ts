import { SupportBalanceHistoryRangePage } from '../pages/SupportBalanceHistoryRangePage.js';
import { SupportBalanceHistoryRangeTechnician } from '../pages/SupportBalanceHistoryRangeTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { SUPPORT_BALANCE_HISTORY_RANGE as data } from './supportBalanceHistoryRange.js';

/**
 * Фикстура кейса AA-901364-001. Preconditions: техник "Test Only Tech 1" с меткой прогона готовится
 * в отдельном браузерном контексте, затем сотрудник поддержки входит, находит его глобальным поиском,
 * открывает "View balance history" и фиксирует исходный интервал дат.
 * Cleanup: возвращает исходный интервал через выбор дат и "Apply".
 */
export const test = defineTest.extend<{
  supportBalanceHistoryRangePage: SupportBalanceHistoryRangePage;
}>({
  /**
   * Готовит открытую историю баланса техника кейса и после теста восстанавливает исходный интервал.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  supportBalanceHistoryRangePage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new SupportBalanceHistoryRangeTechnician(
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
    const support = new SupportBalanceHistoryRangePage(page, technicianEmail);
    await support.prepareCase();
    try {
      await use(support);
    } finally {
      await support.cleanCase();
    }
  },
});
