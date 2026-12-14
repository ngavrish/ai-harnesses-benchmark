import { GuestTechnicianRegistrationRedirectPage } from '../pages/GuestTechnicianRegistrationRedirectPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_REGISTRATION_REDIRECT as data } from './guestTechnicianRegistrationRedirect.js';

/**
 * Фикстура кейса AA-900058-001: до теста (Preconditions) регистрирует и подтверждает новый логин
 * в отдельном контексте браузера, входит им и создаёт гостевого техника ("Access now" в TECHNICIAN);
 * после теста (Cleanup) закрывает регистрационную форму без отправки, выходит из аккаунта
 * и удаляет письма подтверждения. Общие данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianRegistrationRedirectPage: GuestTechnicianRegistrationRedirectPage;
}>({
  /**
   * Готовит портал гостевого техника и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  guestTechnicianRegistrationRedirectPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianRegistrationRedirectPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareGuestTechnician(browser);
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
