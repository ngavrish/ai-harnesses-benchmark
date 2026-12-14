import { FleetToTechnicianSwitchPage } from '../pages/FleetToTechnicianSwitchPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { FLEET_TO_TECHNICIAN_SWITCH as data } from './fleetToTechnicianSwitch.js';

/**
 * Фикстура кейса AA-900035-003: до теста (Preconditions) готовит пользователя кейса, работодателя
 * "AA-900035 owner" и роль эмплои техника, выбирает свои аккаунты и открывает "Logs" своего флит-менеджера;
 * после теста (Cleanup) возвращает пользователя в свой аккаунт флит-менеджера и техника, выходит и удаляет
 * письма кейса.
 */
export const test = defineTest.extend<{
  fleetToTechnicianSwitchPage: FleetToTechnicianSwitchPage;
}>({
  /**
   * Готовит портал флит-менеджера пользователя кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации, приглашение и письма.
   */
  fleetToTechnicianSwitchPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portalPage = new FleetToTechnicianSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portalPage.prepareCase();
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
