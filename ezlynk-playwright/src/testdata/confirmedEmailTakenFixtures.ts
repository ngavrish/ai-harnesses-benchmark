import { ConfirmedEmailTakenPage } from '../pages/ConfirmedEmailTakenPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIRMED_EMAIL_TAKEN as data } from './confirmedEmailTaken.js';

/**
 * Фикстура кейса AA-900006-001: Preconditions — подтверждённый Email прогона и открытая страница
 * "Create a login" без авторизации; Cleanup — удаление писем кейса из ящика (данные стенда
 * кейс не меняет).
 */
export const test = defineTest.extend<{ confirmedEmailTakenPage: ConfirmedEmailTakenPage }>({
  /**
   * Готовит подтверждённый аккаунт и страницу регистрации, после теста удаляет письма кейса.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием письма).
   */
  confirmedEmailTakenPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const signupPage = new ConfirmedEmailTakenPage(page, request);
    try {
      await signupPage.prepareConfirmedCase(browser);
      await use(signupPage);
    } finally {
      await signupPage.account?.deleteCaseMails();
    }
  },
});
