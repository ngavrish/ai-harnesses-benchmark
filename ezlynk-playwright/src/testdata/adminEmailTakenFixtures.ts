import { AdminEmailTakenPage } from '../pages/AdminEmailTakenPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_EMAIL_TAKEN as data } from './adminEmailTaken.js';

/**
 * Фикстура кейса AA-900006-002: Preconditions — открытая без авторизации страница
 * "Create a login". Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{ adminEmailTakenPage: AdminEmailTakenPage }>({
  /**
   * Открывает страницу регистрации в новом браузерном контексте теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут кейса).
   */
  adminEmailTakenPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const signUpPage = new AdminEmailTakenPage(page);
    await signUpPage.openSignUp();
    await use(signUpPage);
  },
});
