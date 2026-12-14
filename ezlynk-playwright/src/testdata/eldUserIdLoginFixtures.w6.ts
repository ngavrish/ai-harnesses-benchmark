import { EldUserIdLoginPage, EldUserIdRegistrationPage } from '../pages/EldUserIdLoginPage.w6.js';
import { test as defineTest } from '../uiFixtures.js';
import { ELD_USER_ID_LOGIN as data } from './eldUserIdLogin.w6.js';
import { REGISTRATION_CONFIRM_MAIL as registration } from './registrationConfirmMail.js';

/**
 * Фикстура кейса AA-900014-001. Preconditions: ELD User ID логина кейса прочитан из окружения,
 * в отдельном профиле браузера Email прогона зарегистрирован и подтверждён, в профиле теста
 * открыта "LOG IN TO EZ LYNK". Cleanup: выход из аккаунта, удаление писем кейса, закрытие профиля подготовки.
 */
export const test = defineTest.extend<{ eldUserIdLoginPage: EldUserIdLoginPage }>({
  /**
   * Готовит логин кейса и страницу входа, после теста выполняет Cleanup.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письма и вход.
   */
  eldUserIdLoginPage: async ({ browser, page, request }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const eldUserId = data.readEldUserId();
    const prepContext = await browser.newContext();
    const registrar = new EldUserIdRegistrationPage(await prepContext.newPage(), request);
    const loginPage = new EldUserIdLoginPage(page, registration.credentials.baseUrl, eldUserId);
    try {
      await registrar.registerConfirmedLogin();
      await loginPage.prepareCase();
      await use(loginPage);
    } finally {
      await loginPage.cleanUpCase();
      await registrar.deleteCaseMails();
      await prepContext.close();
    }
  },
});
