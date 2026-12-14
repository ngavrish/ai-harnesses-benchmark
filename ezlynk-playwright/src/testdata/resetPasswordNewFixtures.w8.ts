import { ResetPasswordNewPage } from '../pages/ResetPasswordNewPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { RESET_PASSWORD_NEW as data } from './resetPasswordNew.w8.js';

/**
 * Фикстура кейса AA-900073-001: до теста (Preconditions) готовит подтверждённый логин кейса, письмо
 * "Reset Password" и открытую ссылкой "here" форму нового пароля; после теста (Cleanup) возвращает
 * пароль TEST_PASSWORD и удаляет письма кейса из ящика.
 */
export const test = defineTest.extend<{
  resetPasswordNewPage: ResetPasswordNewPage;
}>({
  /**
   * Готовит форму нового пароля и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письма.
   */
  resetPasswordNewPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const resetPage = new ResetPasswordNewPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await resetPage.prepareCase();
      await use(resetPage);
    } finally {
      await resetPage.cleanCase();
    }
  },
});
