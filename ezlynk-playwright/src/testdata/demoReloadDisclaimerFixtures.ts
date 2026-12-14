import { DemoReloadDisclaimerPage } from '../pages/DemoReloadDisclaimerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_LINK_DISCLAIMER as demo } from './demoLinkDisclaimer.js';

/**
 * Фикстура кейса AA-900751-001: вход техником A, demo-профиль создан визардом "View demo", его адрес и
 * время создания записаны, дисклеймер создания закрыт "Cancel"; после теста (Cleanup) дисклеймер
 * закрывается кнопкой "Cancel".
 */
export const test = defineTest.extend<{
  demoReloadDisclaimerPage: DemoReloadDisclaimerPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и создание demo-профиля бывают дольше минуты.
   */
  demoReloadDisclaimerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(demo.testTimeoutMs);
    const demoReloadDisclaimerPage = new DemoReloadDisclaimerPage(page);
    let prepareError: unknown;
    try {
      await demoReloadDisclaimerPage.prepareCase();
      await use(demoReloadDisclaimerPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoReloadDisclaimerPage.cleanUpCase(),
      ]);
    }
  },
});
