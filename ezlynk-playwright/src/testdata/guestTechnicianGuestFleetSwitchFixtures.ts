import { GuestTechnicianGuestFleetSwitchPage } from '../pages/GuestTechnicianGuestFleetSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_GUEST_FLEET_SWITCH as data } from './guestTechnicianGuestFleetSwitch.js';

/**
 * Фикстура кейса AA-900066-002: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин, создаёт гостевой аккаунт флит-менеджера ("Access now" в FLEET MANAGER) и выходит;
 * затем в контексте теста пользователь входит и нажимает "Access now" в TECHNICIAN — открывается "Customers".
 * После теста (Cleanup) возвращается в портал техника через 9dot, выходит и удаляет письма подтверждения.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianGuestFleetSwitchPage: GuestTechnicianGuestFleetSwitchPage;
}>({
  /**
   * Готовит гостевого техника с гостевым флит-менеджером на странице "Customers" и выполняет Cleanup.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianGuestFleetSwitchPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianGuestFleetSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openGuestTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
