import { FleetManagerReloginPage } from '../pages/FleetManagerReloginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FLEET_MANAGER_RELOGIN as data } from './fleetManagerRelogin.js';

/**
 * Фикстура кейса AA-900020-003: Preconditions — логин зарегистрирован и подтверждён в отдельном профиле
 * браузера, в профиле теста выбран портал флит-менеджера и выполнен выход, открыта "LOG IN TO EZ LYNK";
 * Cleanup — закрыть 9dot и выйти из аккаунта (гостевой флит-менеджер не удаляется), удалить письма.
 */
export const test = defineTest.extend<{ fleetManagerReloginPage: FleetManagerReloginPage }>({
  /**
   * Готовит страницу входа и после теста выходит из аккаунта.
   * @param fixtures — Браузер и чистая страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста (таймаут с регистрацией и письмом).
   */
  fleetManagerReloginPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const reloginPage = new FleetManagerReloginPage(page);
    try {
      await reloginPage.prepareCase(browser, testInfo.repeatEachIndex + testInfo.retry * 100);
      await use(reloginPage);
    } finally {
      await reloginPage.cleanUpCase();
    }
  },
});
