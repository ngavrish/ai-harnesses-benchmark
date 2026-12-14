import { GuestFleetManagerPortalPage } from '../pages/GuestFleetManagerPortalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_FLEET_MANAGER_PORTAL as data } from './guestFleetManagerPortal.js';

/**
 * Фикстура кейса AA-900020-002: Preconditions — логин драйвера зарегистрирован и подтверждён в отдельном
 * профиле браузера, в профиле теста открыта "LOG IN TO EZ LYNK"; Cleanup — закрыть 9dot и выйти
 * из аккаунта (гостевой флит-менеджер не удаляется), удалить письма подтверждения.
 */
export const test = defineTest.extend<{ guestFleetManagerPortalPage: GuestFleetManagerPortalPage }>(
  {
    /**
     * Готовит страницу входа и после теста выходит из аккаунта.
     * @param fixtures — Браузер и чистая страница теста.
     * @param use — Выполняет тест с подготовленной страницей.
     * @param testInfo — Настройки теста (таймаут с регистрацией и письмом).
     */
    guestFleetManagerPortalPage: async ({ browser, page }, use, testInfo) => {
      testInfo.setTimeout(data.testTimeoutMs);
      const portalPage = new GuestFleetManagerPortalPage(page);
      try {
        await portalPage.prepareCase(browser, testInfo.repeatEachIndex + testInfo.retry * 100);
        await use(portalPage);
      } finally {
        await portalPage.cleanUpCase();
      }
    },
  },
);
