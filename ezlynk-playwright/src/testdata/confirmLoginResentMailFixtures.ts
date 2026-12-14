import { ConfirmLoginResentMailPage } from '../pages/ConfirmLoginResentMailPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIRM_LOGIN_RESENT_MAIL as data } from './confirmLoginResentMail.js';

/**
 * Фикстура кейса AA-900008-002: Preconditions — зарегистрированный неподтверждённый Email кейса,
 * нажатая "Resend Link" и повторное письмо в ящике; Cleanup — удаление писем кейса
 * (подтверждение не откатывается).
 */
export const test = defineTest.extend<{ confirmLoginResentMailPage: ConfirmLoginResentMailPage }>({
  /**
   * Готовит Email кейса с повторно отправленным письмом и после теста удаляет письма кейса.
   * @param fixtures — Браузерная страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  confirmLoginResentMailPage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const confirmPage = new ConfirmLoginResentMailPage(page, request);
    try {
      await confirmPage.prepareResentCase();
      await use(confirmPage);
    } finally {
      await confirmPage.deleteCaseMails();
    }
  },
});
