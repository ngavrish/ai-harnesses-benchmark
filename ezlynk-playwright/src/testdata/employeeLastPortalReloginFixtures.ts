import { EmployeeLastPortalReloginPage } from '../pages/EmployeeLastPortalReloginPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_LAST_PORTAL_RELOGIN as data } from './employeeLastPortalRelogin.js';

/**
 * Фикстура кейса AA-900826-001: до теста (Preconditions) техник A приглашает эмплои кейса, эмплои завершает
 * регистрацию по письму, входит, открывает портал "Technician" в аккаунте эмплои и выходит; после теста
 * (Cleanup) выход из аккаунта и удаление своего эмплои и писем ему.
 */
export const test = defineTest.extend<{
  employeeLastPortalReloginPage: EmployeeLastPortalReloginPage;
}>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeLastPortalReloginPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employee = new EmployeeLastPortalReloginPage(page, data.readEnv('WEB_BASE_URL'));
    employee.browser = browser;
    employee.attempt = info.repeatEachIndex + info.retry * 100;
    try {
      await employee.prepareCase();
      await use(employee);
    } finally {
      await employee.cleanUpCase();
    }
  },
});
