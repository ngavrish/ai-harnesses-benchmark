import { ConfirmLoginSameServerPage } from '../pages/ConfirmLoginSameServerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIRM_LOGIN_SAME_SERVER as data } from './confirmLoginSameServer.js';

/**
 * Фикстура кейса AA-900010-001: Preconditions — сервер "Create a login" записан, Email кейса
 * зарегистрирован, в ящике исходное письмо; Cleanup — удаление писем кейса
 * (подтверждение не откатывается).
 */
export const test = defineTest.extend<{ confirmLoginSameServerPage: ConfirmLoginSameServerPage }>({
  /**
   * Готовит Email кейса с исходным письмом и после теста удаляет письма кейса.
   * @param fixtures — Браузерная страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
   */
  confirmLoginSameServerPage: async ({ page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const confirmPage = new ConfirmLoginSameServerPage(page, request);
    try {
      await confirmPage.prepareResendCase();
      await use(confirmPage);
    } finally {
      await confirmPage.deleteCaseMails();
    }
  },
});
