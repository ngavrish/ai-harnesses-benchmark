import { LoginInfoSubscriptionsPage } from '../pages/LoginInfoSubscriptionsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { LOGIN_INFO_SUBSCRIPTIONS as data } from './loginInfoSubscriptions.js';

/**
 * Фикстура кейса AA-901021-001: вход техником A, активная подписка Drivewyze и экран
 * "Login Information" до теста; Cleanup — закрыть экран оформления подписки (вернуть портал техника).
 */
export const test = defineTest.extend<{ loginInfoSubscriptionsPage: LoginInfoSubscriptionsPage }>({
  /**
   * Готовит экран "Login Information", после теста закрывает экран оформления и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда и оплаты.
   */
  loginInfoSubscriptionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginInfoSubscriptionsPage = new LoginInfoSubscriptionsPage(page);
    let prepareError: unknown;
    try {
      await loginInfoSubscriptionsPage.prepareCase();
      await use(loginInfoSubscriptionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => loginInfoSubscriptionsPage.openTechnicianPortal(),
      ]);
    }
  },
});
