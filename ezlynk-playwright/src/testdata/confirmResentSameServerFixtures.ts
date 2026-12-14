import { ConfirmResentSameServerPage } from '../pages/ConfirmResentSameServerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIRM_RESENT_SAME_SERVER as data } from './confirmResentSameServer.js';

/**
 * Фикстура кейса AA-900010-002: Preconditions — сервер "Create a login" записан, Email кейса
 * зарегистрирован, нажата "Resend Link", в ящике повторное письмо; Cleanup — удаление писем кейса
 * (подтверждение не откатывается).
 */
export const test = defineTest.extend<{ confirmResentSameServerPage: ConfirmResentSameServerPage }>(
  {
    /**
     * Готовит Email кейса с повторно отправленным письмом и после теста удаляет письма кейса.
     * @param fixtures — Браузерная страница и HTTP-контекст теста.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием писем).
     */
    confirmResentSameServerPage: async ({ page, request }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const confirmPage = new ConfirmResentSameServerPage(page, request);
      try {
        await confirmPage.prepareResentCase();
        await use(confirmPage);
      } finally {
        await confirmPage.deleteCaseMails();
      }
    },
  },
);
