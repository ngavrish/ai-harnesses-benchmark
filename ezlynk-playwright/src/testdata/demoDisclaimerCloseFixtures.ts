import { DemoDisclaimerClosePage } from '../pages/DemoDisclaimerClosePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_LINK_DISCLAIMER as demo } from './demoLinkDisclaimer.js';

/**
 * Фикстура кейса AA-900753-001: вход техником A, demo-профиль создан визардом "View demo", его адрес и
 * время создания записаны, дисклеймер создания закрыт "Cancel". Cleanup кейса не требуется; если тест
 * упал с открытым дисклеймером, он закрывается кнопкой "Cancel".
 */
export const test = defineTest.extend<{
  demoDisclaimerClosePage: DemoDisclaimerClosePage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и создание demo-профиля бывают дольше минуты.
   */
  demoDisclaimerClosePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(demo.testTimeoutMs);
    const demoDisclaimerClosePage = new DemoDisclaimerClosePage(page);
    let prepareError: unknown;
    try {
      await demoDisclaimerClosePage.prepareCase();
      await use(demoDisclaimerClosePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoDisclaimerClosePage.cleanUpCase(),
      ]);
    }
  },
});
