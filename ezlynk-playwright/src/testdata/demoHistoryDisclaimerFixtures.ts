import { DemoHistoryDisclaimerPage } from '../pages/DemoHistoryDisclaimerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_LINK_DISCLAIMER as demo } from './demoLinkDisclaimer.js';

/**
 * Фикстура кейса AA-900750-001: вход техником A, в этой же вкладке demo-профиль создан визардом
 * "View demo" и открыт, адрес и время создания записаны, дисклеймер создания закрыт "Cancel" (страница
 * профиля остаётся в истории браузера); после теста (Cleanup) дисклеймер закрывается кнопкой "Cancel".
 */
export const test = defineTest.extend<{
  demoHistoryDisclaimerPage: DemoHistoryDisclaimerPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и создание demo-профиля бывают дольше минуты.
   */
  demoHistoryDisclaimerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(demo.testTimeoutMs);
    const demoHistoryDisclaimerPage = new DemoHistoryDisclaimerPage(page);
    let prepareError: unknown;
    try {
      await demoHistoryDisclaimerPage.prepareCase();
      await use(demoHistoryDisclaimerPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoHistoryDisclaimerPage.cleanUpCase(),
      ]);
    }
  },
});
