import { EmployeeGuestFleetAccountPage } from '../pages/EmployeeGuestFleetAccountPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_GUEST_FLEET_ACCOUNT as data } from './employeeGuestFleetAccount.js';

/**
 * Фикстура кейса AA-900829-001: до теста (Preconditions) техник A приглашает эмплои прогона,
 * эмплои принимает приглашение по письму, входит и открывает "Customers" портала техника;
 * после теста (Cleanup) эмплои возвращается в портал техника и выходит, техник A удаляет эмплои
 * прогона, письма кейса удаляются. Гостевой аккаунт флит-менеджера не удаляется.
 */
export const test = defineTest.extend<{
  employeeGuestFleetAccountPage: EmployeeGuestFleetAccountPage;
}>({
  /**
   * Готовит портал техника эмплои прогона и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  employeeGuestFleetAccountPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portalPage = new EmployeeGuestFleetAccountPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portalPage.prepareCase();
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
