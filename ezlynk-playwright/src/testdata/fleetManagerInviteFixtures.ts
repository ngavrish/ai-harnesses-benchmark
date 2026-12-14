import { FleetManagerInvitePage } from '../pages/FleetManagerInvitePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { FLEET_MANAGER_INVITE as data } from './fleetManagerInvite.js';

/**
 * Фикстура кейса AA-900810-001: до теста (Preconditions) в отдельном профиле готовит зарегистрированного
 * флит-менеджера, затем входит техником A и открывает "Manage Employees" без приглашения и писем
 * флит-менеджеру; после теста (Cleanup) удаляет приглашение ("Delete invite" → "Delete"), письмо-приглашение
 * и письма подтверждения логина из ящика.
 */
export const test = defineTest.extend<{ fleetManagerInvitePage: FleetManagerInvitePage }>({
  /**
   * Готовит флит-менеджера и страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузер и браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письма.
   */
  fleetManagerInvitePage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const employeesPage = new FleetManagerInvitePage(page);
    let prepareError: unknown;
    try {
      await employeesPage.prepareFleetManager(browser);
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
        async () => {
          await employeesPage.fleetManager?.deleteConfirmMails();
        },
      ]);
    }
  },
});
