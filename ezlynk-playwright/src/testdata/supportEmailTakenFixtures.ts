import { SupportEmailTakenPage } from '../pages/SupportEmailTakenPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { SUPPORT_EMAIL_TAKEN as data } from './supportEmailTaken.js';

/**
 * Фикстура кейса AA-900006-003: Preconditions — открытая без авторизации страница
 * "Create a login". Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{ supportEmailTakenPage: SupportEmailTakenPage }>({
  /**
   * Открывает страницу регистрации в новом браузерном контексте теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут кейса).
   */
  supportEmailTakenPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const signUpPage = new SupportEmailTakenPage(page);
    await signUpPage.openSignUp();
    await use(signUpPage);
  },
});
