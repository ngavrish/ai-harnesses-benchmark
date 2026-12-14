import { DemoViewOpenPage } from '../pages/DemoViewOpenPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_VIEW_OPEN as data } from './demoViewOpen.js';

/**
 * Фикстура кейса AA-900456-001: вход техником A, визард "View demo" пройден до шага
 * "3. Select configuration"; после теста (Cleanup) ECU Editor закрывается.
 */
export const test = defineTest.extend<{
  demoViewOpenPage: DemoViewOpenPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: создание demo-профиля и обход папок бывают дольше минуты.
   */
  demoViewOpenPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoViewOpenPage = new DemoViewOpenPage(page);
    let prepareError: unknown;
    try {
      await demoViewOpenPage.prepareCase();
      await use(demoViewOpenPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoViewOpenPage.cleanUpCase(),
      ]);
    }
  },
});
