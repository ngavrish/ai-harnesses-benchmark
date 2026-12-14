import { GuestTechnicianNoFleetSwitchPage } from '../pages/GuestTechnicianNoFleetSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_NO_FLEET_SWITCH as data } from './guestTechnicianNoFleetSwitch.js';

/**
 * Фикстура кейса AA-900066-001: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин; затем в контексте теста пользователь входит и нажимает "Access now" в TECHNICIAN —
 * открывается "Customers" гостевого техника без аккаунта флит-менеджера.
 * После теста (Cleanup) возвращается в портал техника через 9dot, выходит и удаляет письма подтверждения.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianNoFleetSwitchPage: GuestTechnicianNoFleetSwitchPage;
}>({
  /**
   * Готовит гостевого техника на странице "Customers" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianNoFleetSwitchPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianNoFleetSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openGuestTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
