import { SupportLogDetailsPage } from '../pages/SupportLogDetailsPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_LOG_DETAILS as data } from './supportLogDetails.js';

/**
 * Фикстура кейса AA-901167-001: вход администратором, страница "Mobile and AA Logs" и запись значений первой
 * строки до теста; закрытие боковой панели (Cleanup) после теста.
 */
export const test = defineTest.extend<{
  supportLogDetailsPage: SupportLogDetailsPage;
}>({
  /**
   * Готовит страницу "Mobile and AA Logs" и после теста закрывает боковую панель.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для тайм-аута кейса.
   */
  supportLogDetailsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const logsPage = new SupportLogDetailsPage(page);
    let prepareError: unknown;
    try {
      await logsPage.prepareCase();
      await use(logsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => logsPage.closeDetailsPanel(),
      ]);
    }
  },
});
