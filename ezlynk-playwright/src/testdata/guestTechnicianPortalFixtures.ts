import { GuestTechnicianPortalPage } from '../pages/GuestTechnicianPortalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_PORTAL as data } from './guestTechnicianPortal.js';

/**
 * Фикстура кейса AA-900020-001: Preconditions — логин кастомера зарегистрирован и подтверждён в отдельном
 * профиле браузера, в профиле теста открыта "LOG IN TO EZ LYNK"; Cleanup — закрыть 9dot и выйти
 * из аккаунта (гостевой техник не удаляется), удалить письма подтверждения.
 */
export const test = defineTest.extend<{ guestTechnicianPortalPage: GuestTechnicianPortalPage }>({
  /**
   * Готовит страницу входа и после теста выходит из аккаунта.
   * @param fixtures — Браузер и чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут с регистрацией и письмом).
   */
  guestTechnicianPortalPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const portalPage = new GuestTechnicianPortalPage(page);
    try {
      await portalPage.prepareCase(browser, testInfo.repeatEachIndex + testInfo.retry * 100);
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
