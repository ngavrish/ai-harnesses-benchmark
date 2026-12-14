import { TechnicianSharingSwitchPortalPage } from '../pages/TechnicianSharingSwitchPortalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { TECHNICIAN_SHARING_SWITCH_PORTAL as data } from './technicianSharingSwitchPortal.js';

/**
 * Фикстура кейса AA-900064-005: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин, делает его техником и выходит из аккаунта; затем в контексте теста техник входит,
 * нажимает "Access now" в TECHNICIAN и попадает на стартовую страницу "Customers".
 * После теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  technicianSharingSwitchPortalPage: TechnicianSharingSwitchPortalPage;
}>({
  /**
   * Готовит авторизованного техника на странице "Customers" и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  technicianSharingSwitchPortalPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portal = new TechnicianSharingSwitchPortalPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portal.prepareFirstLogin(browser);
      await portal.openTechnicianPortal();
      await use(portal);
    } finally {
      await portal.cleanCase();
    }
  },
});
