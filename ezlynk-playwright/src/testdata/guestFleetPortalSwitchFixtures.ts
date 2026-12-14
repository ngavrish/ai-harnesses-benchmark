import { GuestFleetPortalSwitchPage } from '../pages/GuestFleetPortalSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_FLEET_PORTAL_SWITCH as data } from './guestFleetPortalSwitch.js';

/**
 * Фикстура кейса AA-900035-002: до теста (Preconditions) готовит пользователя без своего флит-менеджера
 * с ролями эмплои "AA-900035 owner" в обоих порталах и открывает "Customers" портала техника;
 * после теста (Cleanup) возвращает пользователя в свой аккаунт техника, выходит и удаляет письма кейса.
 */
export const test = defineTest.extend<{
  guestFleetPortalSwitchPage: GuestFleetPortalSwitchPage;
}>({
  /**
   * Готовит портал техника пользователя кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации, приглашения и письма.
   */
  guestFleetPortalSwitchPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portalPage = new GuestFleetPortalSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portalPage.prepareCase();
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
