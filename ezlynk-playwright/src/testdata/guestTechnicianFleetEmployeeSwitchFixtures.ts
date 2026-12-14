import { GuestTechnicianFleetEmployeeSwitchPage } from '../pages/GuestTechnicianFleetEmployeeSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_FLEET_EMPLOYEE_SWITCH as data } from './guestTechnicianFleetEmployeeSwitch.js';

/**
 * Фикстура кейса AA-900066-004: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * флит-менеджера, заполняет его аккаунт и приглашает эмплои, эмплои принимает приглашение; в контексте теста
 * эмплои входит, нажимает "Access now" в FLEET MANAGER и выбирает в 9dot "Technician" — открывается "Customers".
 * После теста (Cleanup) выходит из портала флит-менеджера и удаляет письма кейса.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianFleetEmployeeSwitchPage: GuestTechnicianFleetEmployeeSwitchPage;
}>({
  /**
   * Готовит эмплои флит-менеджера на странице "Customers" гостевого техника и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста подготовки.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию, приглашение и письма.
   */
  guestTechnicianFleetEmployeeSwitchPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianFleetEmployeeSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openGuestTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
