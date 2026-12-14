import { EmployeeInviteRegistrationPage } from '../pages/EmployeeInviteRegistrationPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { EMPLOYEE_INVITE_REGISTRATION as data } from './employeeInviteRegistration.w6.js';

/**
 * Фикстура кейса AA-900816-001: до теста (Preconditions) регистрирует существующего пользователя,
 * техник A приглашает его и нового эмплои; после теста (Cleanup) техник A удаляет обе строки и письма кейса.
 */
export const test = defineTest.extend<{
  employeeInviteRegistrationPage: EmployeeInviteRegistrationPage;
}>({
  /**
   * Готовит приглашения кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса нового эмплои).
   */
  employeeInviteRegistrationPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const invite = new EmployeeInviteRegistrationPage(page, data.readEnv('WEB_BASE_URL'));
    invite.browser = browser;
    invite.attempt = info.repeatEachIndex + info.retry * 100;
    try {
      await invite.prepareCase();
      await use(invite);
    } finally {
      await invite.cleanUpCase();
    }
  },
});
