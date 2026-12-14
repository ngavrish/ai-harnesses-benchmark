import { FleetEmployeeInvitePage } from '../pages/FleetEmployeeInvitePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { FLEET_EMPLOYEE_INVITE as data } from './fleetEmployeeInvite.w7.js';

/**
 * Фикстура кейса AA-900808-001: до теста (Preconditions) создаёт тестового флит-менеджера и его
 * зарегистрированного эмплои, входит техником A и открывает "Manage Employees"; после теста (Cleanup)
 * удаляет приглашение техника A ("Delete invite") и письма кейса.
 */
export const test = defineTest.extend<{ fleetEmployeeInvitePage: FleetEmployeeInvitePage }>({
  /**
   * Готовит страницу "Manage Employees" техника A и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на подготовку и письма.
   */
  fleetEmployeeInvitePage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const fleetPage = new FleetEmployeeInvitePage(page, data.technician.baseUrl);
    let prepareError: unknown;
    try {
      await fleetPage.prepareCase();
      await use(fleetPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => fleetPage.cleanUpCase(),
      ]);
    }
  },
});
