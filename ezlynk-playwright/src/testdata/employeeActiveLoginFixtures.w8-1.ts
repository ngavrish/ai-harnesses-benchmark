import { EmployeeActiveLoginPage } from '../pages/EmployeeActiveLoginPage.w8-1.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { EMPLOYEE_ACTIVE_LOGIN as data } from './employeeActiveLogin.w8.js';

/**
 * Фикстура кейса AA-900820-001: до теста (Preconditions) техник A приглашает эмплои кейса, эмплои
 * завершает регистрацию по письму и получает статус "Active", в профиле теста открывается страница входа;
 * после теста (Cleanup) выход из аккаунта и удаление своего эмплои и писем ему.
 */
export const test = defineTest.extend<{ employeeActiveLoginPage: EmployeeActiveLoginPage }>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeActiveLoginPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employee = new EmployeeActiveLoginPage(page);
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
