import { LoginInfoNamePage } from '../pages/LoginInfoNamePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { LOGIN_INFO_NAME as data } from './loginInfoName.js';

/**
 * Фикстура кейса AA-901016-001: вход техником A, "Login Information" с записанным и очищенным
 * "Name" до теста, Cleanup после теста — вернуть исходное имя.
 */
export const test = defineTest.extend<{ loginInfoNamePage: LoginInfoNamePage }>({
  /**
   * Готовит экран "Login Information", после теста возвращает исходное имя и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  loginInfoNamePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const loginInfoNamePage = new LoginInfoNamePage(page);
    let prepareError: unknown;
    try {
      await loginInfoNamePage.prepareCase();
      await use(loginInfoNamePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => loginInfoNamePage.restoreName(),
      ]);
    }
  },
});
