import { ResetUnconfirmedLoginPage } from '../pages/ResetUnconfirmedLoginPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { RESET_UNCONFIRMED_LOGIN as data } from './resetUnconfirmedLogin.w8.js';

/**
 * Фикстура кейса AA-900079-001: до теста (Preconditions) регистрирует неподтверждённый логин кейса
 * и открывает "LOG IN TO EZ LYNK"; после теста (Cleanup) выходит из аккаунта и удаляет письма кейса из ящика.
 */
export const test = defineTest.extend<{
  resetUnconfirmedLoginPage: ResetUnconfirmedLoginPage;
}>({
  /**
   * Готовит неподтверждённый логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письма.
   */
  resetUnconfirmedLoginPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const resetPage = new ResetUnconfirmedLoginPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await resetPage.prepareCase();
      await use(resetPage);
    } finally {
      await resetPage.cleanCase();
    }
  },
});
