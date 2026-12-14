import { EmployeeListScrollPage } from '../pages/EmployeeListScrollPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_LIST_SCROLL as data } from './employeeListScroll.js';

/**
 * Фикстура кейса AA-900798-001: до теста (Preconditions) входит техником A в окне 1366×768 и приглашает
 * 20 эмплои кейса; после теста (Cleanup) возвращает прокрутку к началу, удаляет свои приглашения и письма.
 */
export const test = defineTest.extend<{ employeeListScrollPage: EmployeeListScrollPage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адресов эмплои).
   */
  employeeListScrollPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeeListScrollPage(page, info.repeatEachIndex + info.retry * 100);
    let prepareError: unknown;
    try {
      await employeesPage.prepareCase();
      await use(employeesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => employeesPage.cleanUpCase(),
      ]);
    }
  },
});
