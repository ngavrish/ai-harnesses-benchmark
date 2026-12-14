import { GuestTechnicianFleetSwitchBackPage } from '../pages/GuestTechnicianFleetSwitchBackPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_FLEET_SWITCH_BACK as data } from './guestTechnicianFleetSwitchBack.js';

/**
 * Фикстура кейса AA-900066-003: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин; в контексте теста пользователь входит, нажимает "Access now" в FLEET MANAGER
 * и выбирает в 9dot "Technician" — открывается "Customers" гостевого техника.
 * После теста (Cleanup) выходит из портала флит-менеджера и удаляет письма подтверждения.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianFleetSwitchBackPage: GuestTechnicianFleetSwitchBackPage;
}>({
  /**
   * Готовит гостевого техника на странице "Customers" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianFleetSwitchBackPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianFleetSwitchBackPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openGuestTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
