import { DemoAcceptLayoutPage } from '../pages/DemoAcceptLayoutPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_ACCEPT_LAYOUT as data } from './demoAcceptLayout.w7.js';

/**
 * Фикстура кейса AA-900754-001: вход техником A, demo-профиль создан визардом "View demo", его адрес и
 * время создания записаны, дисклеймер создания закрыт "Cancel"; обычный профиль "AAT-REAL ECMTCM 1"
 * открыт в ECU Editor во второй вкладке. Cleanup: выход из demo-профиля кнопкой "Exit", вкладка
 * обычного профиля закрывается.
 */
export const test = defineTest.extend<{
  demoAcceptLayoutPage: DemoAcceptLayoutPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход, создание demo-профиля и два редактора дольше минуты.
   */
  demoAcceptLayoutPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoAcceptLayoutPage = new DemoAcceptLayoutPage(page);
    let prepareError: unknown;
    try {
      await demoAcceptLayoutPage.prepareCase();
      await use(demoAcceptLayoutPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoAcceptLayoutPage.cleanUpCase(),
      ]);
    }
  },
});
