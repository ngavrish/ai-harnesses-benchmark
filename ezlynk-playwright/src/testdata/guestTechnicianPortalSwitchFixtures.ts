import { GuestTechnicianPortalSwitchPage } from '../pages/GuestTechnicianPortalSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_PORTAL_SWITCH as data } from './guestTechnicianPortalSwitch.js';

/**
 * Фикстура кейса AA-900035-004: до теста (Preconditions) готовит флит-менеджера без аккаунта техника
 * с ролью эмплои техника "AA-900035 owner" и открывает "Logs" портала флит-менеджера; после теста
 * (Cleanup) возвращает пользователя в портал флит-менеджера и свою компанию, выходит и удаляет письма.
 */
export const test = defineTest.extend<{
  guestTechnicianPortalSwitchPage: GuestTechnicianPortalSwitchPage;
}>({
  /**
   * Готовит портал флит-менеджера пользователя кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации, приглашение и письма.
   */
  guestTechnicianPortalSwitchPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portalPage = new GuestTechnicianPortalSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portalPage.prepareCase();
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
