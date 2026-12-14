import { AdminEmployeeFirmwareStartPage } from '../pages/AdminEmployeeFirmwareStartPage.w3.js';
import { test as defineTest } from '../uiFixtures.w3.js';
import { ADMIN_EMPLOYEE_FIRMWARE_START as data } from './adminEmployeeFirmwareStart.w3.js';

/**
 * Фикстура кейса AA-901352-001: до теста (Preconditions) готовит сотрудника поддержки с доступом "Full"
 * (приглашение администратором и приём по письму либо повторное использование адреса) и открывает
 * страницу входа; после теста (Cleanup) выходит из аккаунта и удаляет письма-приглашения.
 */
export const test = defineTest.extend<{
  adminEmployeeFirmwareStartPage: AdminEmployeeFirmwareStartPage;
}>({
  /**
   * Готовит страницу входа кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  adminEmployeeFirmwareStartPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeePage = new AdminEmployeeFirmwareStartPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await employeePage.prepareCase();
      await use(employeePage);
    } finally {
      await employeePage.cleanUpCase();
    }
  },
});
