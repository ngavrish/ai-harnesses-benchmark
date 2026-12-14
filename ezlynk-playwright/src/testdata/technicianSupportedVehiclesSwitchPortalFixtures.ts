import { TechnicianSupportedVehiclesSwitchPortalPage } from '../pages/TechnicianSupportedVehiclesSwitchPortalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { TECHNICIAN_SUPPORTED_VEHICLES_SWITCH_PORTAL as data } from './technicianSupportedVehiclesSwitchPortal.js';

/**
 * Фикстура кейса AA-900064-008: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин, делает его техником и выходит из аккаунта; затем в контексте теста техник входит,
 * нажимает "Access now" в TECHNICIAN и попадает на стартовую страницу "Customers".
 * После теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  technicianSupportedVehiclesSwitchPortalPage: TechnicianSupportedVehiclesSwitchPortalPage;
}>({
  /**
   * Готовит авторизованного техника на странице "Customers" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  technicianSupportedVehiclesSwitchPortalPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new TechnicianSupportedVehiclesSwitchPortalPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
