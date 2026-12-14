import { PasswordResetLoginPage } from '../pages/PasswordResetLoginPage.js';
import { test as defineTest } from '../uiFixtures.js';

/** Тайм-аут теста с регистрацией, двумя письмами "Reset Password" и возвратом пароля. */
const TEST_TIMEOUT_MS = 900_000;

/**
 * Фикстура кейса AA-900074-001: Preconditions — подтверждённый техник кейса вышел и сбросил пароль
 * на TEST_PASSWORD_NEW, открыта страница "LOG IN TO EZ LYNK"; Cleanup — выход, возврат TEST_PASSWORD
 * через "Forgot your password?" и удаление писем "Reset Password" и подтверждения.
 */
export const test = defineTest.extend<{ passwordResetLoginPage: PasswordResetLoginPage }>({
  /**
   * Готовит логин кейса со сброшенным паролем и выполняет Cleanup после теста.
   * @param fixtures — Страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  passwordResetLoginPage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(TEST_TIMEOUT_MS);
    const loginPage = new PasswordResetLoginPage(page, request);
    try {
      await loginPage.prepareLoginCase();
      await use(loginPage);
    } finally {
      await loginPage.cleanUpResetCase();
    }
  },
});
