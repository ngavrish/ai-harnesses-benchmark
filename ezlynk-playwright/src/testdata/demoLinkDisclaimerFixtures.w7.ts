import { DemoLinkDisclaimerPage } from '../pages/DemoLinkDisclaimerPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_LINK_DISCLAIMER as data } from './demoLinkDisclaimer.js';

/**
 * Фикстура кейса AA-900749-001: вход техником A, demo-профиль создан визардом "View demo", его адрес и
 * время создания записаны до теста; после теста (Cleanup) дисклеймер закрывается кнопкой "Cancel".
 */
export const test = defineTest.extend<{
  demoLinkDisclaimerPage: DemoLinkDisclaimerPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и создание demo-профиля бывают дольше минуты.
   */
  demoLinkDisclaimerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoLinkDisclaimerPage = new DemoLinkDisclaimerPage(page);
    let prepareError: unknown;
    try {
      await demoLinkDisclaimerPage.prepareCase();
      await use(demoLinkDisclaimerPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoLinkDisclaimerPage.cleanUpCase(),
      ]);
    }
  },
});
