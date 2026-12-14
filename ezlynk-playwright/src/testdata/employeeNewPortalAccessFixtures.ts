import { EmployeeNewPortalAccessPage } from '../pages/EmployeeNewPortalAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_NEW_PORTAL_ACCESS as data } from './employeeNewPortalAccess.js';

/**
 * Фикстура кейса AA-900825-001: до теста (Preconditions) техник A во второй сессии приглашает нового эмплои
 * кейса, эмплои принимает приглашение по письму, входит впервые и видит экран выбора портала; после теста
 * (Cleanup) эмплои выходит из аккаунта, техник A удаляет своего эмплои и письма ему.
 */
export const test = defineTest.extend<{
  employeeNewPortalAccessPage: EmployeeNewPortalAccessPage;
}>({
  /**
   * Готовит экран выбора портала нового эмплои и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адреса эмплои).
   */
  employeeNewPortalAccessPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new EmployeeNewPortalAccessPage(page, data.readEnv('WEB_BASE_URL'));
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
