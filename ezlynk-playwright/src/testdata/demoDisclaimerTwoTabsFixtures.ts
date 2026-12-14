import { DemoDisclaimerTwoTabsPage } from '../pages/DemoDisclaimerTwoTabsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_LINK_DISCLAIMER as demo } from './demoLinkDisclaimer.js';

/**
 * Фикстура кейса AA-900457-001: вход техником A, свой demo-профиль создан визардом "View demo", его адрес
 * открыт в двух вкладках с окном "DISCLAIMER". Cleanup кейса не требуется (demo удаляется через 48 ч);
 * вторая вкладка закрывается.
 */
export const test = defineTest.extend<{
  demoDisclaimerTwoTabsPage: DemoDisclaimerTwoTabsPage;
}>({
  /**
   * Выполняет Preconditions и уборку вкладок даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и создание demo-профиля бывают дольше минуты.
   */
  demoDisclaimerTwoTabsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(demo.testTimeoutMs);
    const demoDisclaimerTwoTabsPage = new DemoDisclaimerTwoTabsPage(page);
    let prepareError: unknown;
    try {
      await demoDisclaimerTwoTabsPage.prepareTwoTabs();
      await use(demoDisclaimerTwoTabsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoDisclaimerTwoTabsPage.closeSecondTab(),
      ]);
    }
  },
});
