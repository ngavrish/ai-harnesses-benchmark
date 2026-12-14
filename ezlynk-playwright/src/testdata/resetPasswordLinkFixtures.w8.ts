import { ResetPasswordLinkPage } from '../pages/ResetPasswordLinkPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { RESET_PASSWORD_LINK as data } from './resetPasswordLink.w8.js';

/**
 * Фикстура кейса AA-900072-001: до теста (Preconditions) готовит подтверждённый логин кейса
 * и новое письмо "Reset Password"; после теста (Cleanup) закрывает вкладки письма и формы без "Reset"
 * и удаляет письма кейса из ящика.
 */
export const test = defineTest.extend<{
  resetPasswordLinkPage: ResetPasswordLinkPage;
}>({
  /**
   * Готовит письмо "Reset Password" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письма.
   */
  resetPasswordLinkPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const resetPage = new ResetPasswordLinkPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await resetPage.prepareCase();
      await use(resetPage);
    } finally {
      await resetPage.cleanCase();
    }
  },
});
