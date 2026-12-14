import { SupportLogsPlatformFilterPage } from '../pages/SupportLogsPlatformFilterPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_LOGS_PLATFORM_FILTER as data } from './supportLogsPlatformFilter.js';

/**
 * Фикстура кейса AA-901163-001: вход администратором, страница "Mobile and AA Logs" и исходное
 * значение фильтра "Platform" до теста; возврат исходного значения фильтра (Cleanup) после теста.
 */
export const test = defineTest.extend<{
  supportLogsPlatformFilterPage: SupportLogsPlatformFilterPage;
}>({
  /**
   * Готовит страницу "Mobile and AA Logs" и после теста возвращает исходное значение фильтра.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для тайм-аута кейса.
   */
  supportLogsPlatformFilterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const logsPage = new SupportLogsPlatformFilterPage(page);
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
        () => logsPage.restorePlatformFilter(),
      ]);
    }
  },
});
