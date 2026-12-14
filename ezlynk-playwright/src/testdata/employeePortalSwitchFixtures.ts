import { EmployeePortalSwitchPage } from '../pages/EmployeePortalSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_PORTAL_SWITCH as data } from './employeePortalSwitch.js';

/**
 * Фикстура кейса AA-900827-001: до теста (Preconditions) техник A приглашает эмплои прогона,
 * эмплои принимает приглашение по письму, входит и открывает "Customers" портала "Technician";
 * после теста (Cleanup) эмплои через 9dot возвращается в портал "Technician" и выходит, техник A
 * удаляет эмплои прогона, письма кейса удаляются.
 */
export const test = defineTest.extend<{
  employeePortalSwitchPage: EmployeePortalSwitchPage;
}>({
  /**
   * Готовит портал техника эмплои прогона и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  employeePortalSwitchPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portalPage = new EmployeePortalSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portalPage.prepareCase();
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
