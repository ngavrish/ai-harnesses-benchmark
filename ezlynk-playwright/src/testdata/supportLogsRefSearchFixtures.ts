import { SupportLogsRefSearchPage } from '../pages/SupportLogsRefSearchPage.js';
import { test as defineTest } from '../uiFixtures.w6.js';
import { SUPPORT_LOGS_REF_SEARCH as data } from './supportLogsRefSearch.js';

/**
 * Фикстура кейса AA-901164-001: до теста (Preconditions) входит администратором в раздел
 * "Mobile and AA Logs" и записывает данные кейса; после теста (Cleanup) очищает поле поиска.
 */
export const test = defineTest.extend<{ supportLogsRefSearchPage: SupportLogsRefSearchPage }>({
  /**
   * Готовит раздел "Mobile and AA Logs" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  supportLogsRefSearchPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const logsPage = new SupportLogsRefSearchPage(page);
    try {
      await logsPage.prepareCase();
      await use(logsPage);
    } finally {
      await logsPage.clearSearch();
    }
  },
});
