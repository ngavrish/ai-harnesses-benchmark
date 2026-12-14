import { RegistrationConfirmMailPage } from '../pages/RegistrationConfirmMailPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { REGISTRATION_CONFIRM_MAIL as data } from './registrationConfirmMail.js';

/**
 * Фикстура кейса AA-900002-001: Preconditions — свободный Email кейса и открытая страница
 * "Create a login" без авторизации; Cleanup — удаление писем кейса из ящика.
 */
export const test = defineTest.extend<{ registrationConfirmMailPage: RegistrationConfirmMailPage }>(
  {
    /**
     * Готовит страницу регистрации и после теста удаляет письма "Confirm your EZ LYNK login".
     * @param fixtures — Браузерная страница и HTTP-контекст теста.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием письма).
     */
    registrationConfirmMailPage: async ({ page, request }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const registrationPage = new RegistrationConfirmMailPage(page, request);
      await registrationPage.prepareCase();
      try {
        await use(registrationPage);
      } finally {
        await registrationPage.deleteCaseMails();
      }
    },
  },
);
