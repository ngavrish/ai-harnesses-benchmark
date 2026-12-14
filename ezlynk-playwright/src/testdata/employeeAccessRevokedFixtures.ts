import { EmployeeAccessRevokedPage } from '../pages/EmployeeAccessRevokedPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_ACCESS_REVOKED as data } from './employeeAccessRevoked.js';

/**
 * Фикстура кейса AA-900039-001: до теста (Preconditions) регистрирует техника и пригласившую компанию,
 * техник принимает приглашение эмплои и возвращается в свою компанию, компания во второй сессии
 * переводит эмплои в "Not active"; после теста (Cleanup) компания удаляет эмплои, письма кейса удаляются.
 */
export const test = defineTest.extend<{
  employeeAccessRevokedPage: EmployeeAccessRevokedPage;
}>({
  /**
   * Готовит страницу "Customers" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации и приглашение.
   */
  employeeAccessRevokedPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const revokedPage = new EmployeeAccessRevokedPage(page, data.readEnv('WEB_BASE_URL'));
    revokedPage.browser = browser;
    try {
      await revokedPage.prepareCase();
      await use(revokedPage);
    } finally {
      await revokedPage.cleanUpCase();
    }
  },
});
