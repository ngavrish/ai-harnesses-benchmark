import { GuestTechnicianAppInfoFleetSwitchPage } from '../pages/GuestTechnicianAppInfoFleetSwitchPage.w5.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_APP_INFO_FLEET_SWITCH as data } from './guestTechnicianAppInfoFleetSwitch.w5.js';

/**
 * Фикстура кейса AA-900065-006: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин; затем в контексте теста пользователь входит, нажимает "Access now" в FLEET MANAGER,
 * через 9dot выбирает "Technician" и открывает пункт "Technician App Information" гостевого техника.
 * После теста (Cleanup) возвращается в портал техника через 9dot, выходит и удаляет письма подтверждения.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianAppInfoFleetSwitchPage: GuestTechnicianAppInfoFleetSwitchPage;
}>({
  /**
   * Готовит гостевого техника на стартовой странице "Technician App Information" и выполняет Cleanup.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianAppInfoFleetSwitchPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianAppInfoFleetSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openGuestTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
