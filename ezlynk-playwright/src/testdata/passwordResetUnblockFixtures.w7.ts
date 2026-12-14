import { PasswordResetUnblockPage } from '../pages/PasswordResetUnblockPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { PASSWORD_RESET_UNBLOCK as data } from './passwordResetUnblock.w7.js';

/**
 * Фикстура кейса AA-900078-001: Preconditions — подтверждённый техник кейса заблокирован десятью
 * неверными паролями, открыта страница "LOG IN TO EZ LYNK"; Cleanup — выход, возврат исходного пароля
 * и удаление писем "Reset Password", о блокировке и подтверждения.
 */
export const test = defineTest.extend<{ passwordResetUnblockPage: PasswordResetUnblockPage }>({
  /**
   * Готовит заблокированный логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  passwordResetUnblockPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const resetPage = new PasswordResetUnblockPage(page);
    try {
      await resetPage.prepareResetCase(browser);
      await use(resetPage);
    } finally {
      await resetPage.cleanUpResetCase();
    }
  },
});
