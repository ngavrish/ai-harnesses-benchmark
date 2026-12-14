import { DriverEmployeeInvitePage } from '../pages/DriverEmployeeInvitePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DRIVER_EMPLOYEE_INVITE as data } from './driverEmployeeInvite.js';

/**
 * Фикстура кейса AA-900811-001: до теста (Preconditions) входит техником A и открывает "Manage Employees"
 * без приглашения на Email драйвера и без писем-приглашений ему; после теста (Cleanup) удаляет приглашение
 * ("Delete invite" → "Delete") и письмо-приглашение из ящика.
 */
export const test = defineTest.extend<{ driverEmployeeInvitePage: DriverEmployeeInvitePage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письмо.
   */
  driverEmployeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new DriverEmployeeInvitePage(page);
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
        () => employeesPage.deleteInvitation(),
        () => employeesPage.deleteInviteMails(),
      ]);
    }
  },
});
