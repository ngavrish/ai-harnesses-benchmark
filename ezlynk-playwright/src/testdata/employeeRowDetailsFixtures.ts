import { EmployeeRowDetailsPage } from '../pages/EmployeeRowDetailsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EMPLOYEE_ROW_DETAILS as data } from './employeeRowDetails.js';

/** Эмплои кейса AA-900794-001 на одной странице техника A. */
type CaseEmployees = { active: EmployeeRowDetailsPage; inactive: EmployeeRowDetailsPage };

/**
 * Фикстура кейса AA-900794-001: до теста (Preconditions) входит техником A, приглашает и регистрирует
 * по письмам эмплои "AA-900794 active" (статус "Active") и "AA-900794 inactive" (статус "Not active"),
 * фиксирует их даты регистрации и оставляет "Manage Employees" со снятым "Show not active";
 * после теста (Cleanup) удаляет своих эмплои и письма им и снимает чекбокс "Show not active".
 */
export const test = defineTest.extend<{ employeeRowDetails: CaseEmployees }>({
  /**
   * Готовит эмплои кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленными эмплои.
   * @param info — Метаданные теста (таймаут, номер повтора для адресов эмплои).
   */
  employeeRowDetails: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const attempt = info.repeatEachIndex + info.retry * 100;
    const { active: activeData, inactive: inactiveData } = data.employees;
    const active = new EmployeeRowDetailsPage(
      page,
      browser,
      data.buildEmployeeEmail(activeData.tag, attempt),
      activeData.lastName,
    );
    const inactive = new EmployeeRowDetailsPage(
      page,
      browser,
      data.buildEmployeeEmail(inactiveData.tag, attempt),
      inactiveData.lastName,
    );
    let prepareError: unknown;
    try {
      await active.logIn();
      await active.prepareEmployee(data.statuses.active);
      await inactive.prepareEmployee(data.statuses.notActive);
      await inactive.setShowNotActive(false);
      await use({ active, inactive });
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => inactive.deleteCaseEmployee(),
        () => active.deleteCaseEmployee(),
        () => active.setShowNotActive(false),
      ]);
    }
  },
});
