import { CloudPidsRestrictedScrollPage } from '../pages/CloudPidsRestrictedScrollPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_SCROLL as data } from './cloudPidsRestrictedScroll.js';

/**
 * Фикстура кейса AA-901299-001: вход администратором, записей в списке больше одной порции
 * подгрузки и вкладка "RESTRICTED". Cleanup кейса не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedScrollPage: CloudPidsRestrictedScrollPage;
}>({
  /**
   * Готовит вкладку "RESTRICTED", после теста выполняет Cleanup и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  cloudPidsRestrictedScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const scrollPage = new CloudPidsRestrictedScrollPage(page);
    let prepareError: unknown;
    try {
      await scrollPage.prepareCase();
      await use(scrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => scrollPage.cleanCase(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
