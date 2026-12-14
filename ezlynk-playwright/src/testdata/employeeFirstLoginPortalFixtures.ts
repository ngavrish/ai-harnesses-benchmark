import { EmployeeFirstLoginPortalPage } from '../pages/EmployeeFirstLoginPortalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_FIRST_LOGIN_PORTAL as data } from './employeeFirstLoginPortal.js';

/**
 * Фикстура кейса AA-900821-001: до теста (Preconditions) техник A приглашает нового эмплои кейса, эмплои
 * завершает регистрацию по письму, открывается страница входа; после теста (Cleanup) выход из аккаунта
 * и удаление своего эмплои и писем ему.
 */
export const test = defineTest.extend<{
  employeeFirstLoginPortalPage: EmployeeFirstLoginPortalPage;
}>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeFirstLoginPortalPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employee = new EmployeeFirstLoginPortalPage(page, data.readEnv('WEB_BASE_URL'));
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
