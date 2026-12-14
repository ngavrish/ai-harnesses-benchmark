import { EmployeeAccountProfilePage } from '../pages/EmployeeAccountProfilePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_ACCOUNT_PROFILE as data } from './employeeAccountProfile.js';

/**
 * Фикстура кейса AA-901024-001: вход техником B в свой аккаунт, "Login Information" с записанными
 * данными профиля до теста, Cleanup после теста — вернуться в аккаунт техника B.
 */
export const test = defineTest.extend<{ employeeAccountProfilePage: EmployeeAccountProfilePage }>({
  /**
   * Готовит экран "Login Information", после теста возвращает свой аккаунт и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  employeeAccountProfilePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const employeeAccountProfilePage = new EmployeeAccountProfilePage(page);
    let prepareError: unknown;
    try {
      await employeeAccountProfilePage.prepareCase();
      await use(employeeAccountProfilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => employeeAccountProfilePage.restoreOwnAccount(),
      ]);
    }
  },
});
