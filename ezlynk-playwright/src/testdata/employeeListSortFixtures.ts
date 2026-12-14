import { EmployeeListSortPage } from '../pages/EmployeeListSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_LIST_SORT as data } from './employeeListSort.js';

/**
 * Фикстура кейса AA-900799-001: до теста (Preconditions) входит техником A и готовит эмплои кейса
 * (Pending, Active, Not active) с установленным "Show not active"; после теста (Cleanup) удаляет своих эмплои
 * и письма, возвращает исходную сортировку и снимает "Show not active".
 */
export const test = defineTest.extend<{ employeeListSortPage: EmployeeListSortPage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адресов эмплои).
   */
  employeeListSortPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new EmployeeListSortPage(
      page,
      browser,
      info.repeatEachIndex + info.retry * 100,
    );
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
