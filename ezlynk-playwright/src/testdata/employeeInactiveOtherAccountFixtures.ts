import { EmployeeInactiveOtherAccountPage } from '../pages/EmployeeInactiveOtherAccountPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_INACTIVE_OTHER_ACCOUNT as data } from './employeeInactiveOtherAccount.js';

/**
 * Фикстура кейса AA-900818-001: до теста (Preconditions) техник A во второй сессии готовит эмплои кейса
 * со статусом "Not active", страница теста открывает форму входа; после теста (Cleanup) выход из аккаунта,
 * техник A удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{
  employeeInactiveOtherAccountPage: EmployeeInactiveOtherAccountPage;
}>({
  /**
   * Готовит форму входа и эмплои кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeInactiveOtherAccountPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new EmployeeInactiveOtherAccountPage(page, data.readEnv('WEB_BASE_URL'));
    portal.browser = browser;
    portal.attempt = info.repeatEachIndex + info.retry * 100;
    try {
      await portal.prepareCase();
      await use(portal);
    } finally {
      await portal.cleanUpCase();
    }
  },
});
