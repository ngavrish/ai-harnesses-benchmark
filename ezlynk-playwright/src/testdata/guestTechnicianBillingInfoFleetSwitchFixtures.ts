import { GuestTechnicianBillingInfoFleetSwitchPage } from '../pages/GuestTechnicianBillingInfoFleetSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_BILLING_INFO_FLEET_SWITCH as data } from './guestTechnicianBillingInfoFleetSwitch.js';

/**
 * Фикстура кейса AA-900065-011: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин; затем в контексте теста пользователь входит, нажимает "Access now" в FLEET MANAGER,
 * через 9dot выбирает "Technician" и открывает "Billing Info" гостевого техника.
 * После теста (Cleanup) возвращается в портал техника через 9dot, выходит и удаляет письма подтверждения.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianBillingInfoFleetSwitchPage: GuestTechnicianBillingInfoFleetSwitchPage;
}>({
  /**
   * Готовит гостевого техника на странице "Billing Info" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianBillingInfoFleetSwitchPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new GuestTechnicianBillingInfoFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openGuestTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
