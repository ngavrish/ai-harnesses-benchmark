import { GuestTechnicianRegistrationPage } from '../pages/GuestTechnicianRegistrationPage.w2.w7-1.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { GUEST_TECHNICIAN_REGISTRATION as data } from './guestTechnicianRegistration.w7-1.js';

/**
 * Фикстура кейса AA-900062-001: до теста (Preconditions) готовит подтверждённый логин кейса,
 * создаёт гостевого техника кнопкой "Access now" и открывает "Fill in to complete the registration";
 * после теста (Cleanup) удаляет письма подтверждения из ящика. Отправка формы по кейсу не откатывается:
 * следующий прогон берёт следующий суффикс -N.
 */
export const test = defineTest.extend<{
  guestTechnicianRegistrationPage: GuestTechnicianRegistrationPage;
}>({
  /**
   * Готовит регистрационную форму гостевого техника и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianRegistrationPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const registrationPage = new GuestTechnicianRegistrationPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    try {
      await registrationPage.prepareCase();
      await use(registrationPage);
    } finally {
      await registrationPage.cleanCase();
    }
  },
});
