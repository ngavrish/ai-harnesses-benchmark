import { EmployeeExistingPortalSelectPage } from '../pages/EmployeeExistingPortalSelectPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_EXISTING_PORTAL_SELECT as data } from './employeeExistingPortalSelect.js';

/**
 * Фикстура кейса AA-900822-001: до теста (Preconditions) техник A приглашает эмплои кейса, эмплои
 * завершает регистрацию по письму и входит в другом профиле браузера, в профиле теста открывается страница
 * входа; после теста (Cleanup) выход из аккаунта и удаление своего эмплои и писем ему.
 */
export const test = defineTest.extend<{
  employeeExistingPortalSelectPage: EmployeeExistingPortalSelectPage;
}>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeExistingPortalSelectPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employee = new EmployeeExistingPortalSelectPage(page, data.readEnv('WEB_BASE_URL'));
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
