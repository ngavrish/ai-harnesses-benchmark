import { EmployeeStatusScopePage } from '../pages/EmployeeStatusScopePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_STATUS_SCOPE as data } from './employeeStatusScope.js';

/**
 * Фикстура кейса AA-900802-001: до теста (Preconditions) техник A приглашает эмплои кейса, эмплои принимает
 * приглашение по письму, открывается "Manage Employees" со статусом "Active"; после теста (Cleanup) техник A
 * возвращает статус "Active" через "Show not active", снимает чекбокс и удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{ employeeStatusScopePage: EmployeeStatusScopePage }>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeStatusScopePage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const scope = new EmployeeStatusScopePage(page, data.readEnv('WEB_BASE_URL'));
    scope.browser = browser;
    scope.attempt = info.repeatEachIndex + info.retry * 100;
    try {
      await scope.prepareCase();
      await use(scope);
    } finally {
      await scope.cleanUpCase();
    }
  },
});
