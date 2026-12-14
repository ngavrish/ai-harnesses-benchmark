import { PortalSwitchPage } from '../pages/PortalSwitchPage.w6-1.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { PORTAL_SWITCH as data } from './portalSwitch.w6.js';

/**
 * Фикстура кейса AA-900035-001: до теста (Preconditions) готовит пользователя кейса, работодателя
 * "AA-900035 owner" и роли эмплои в обоих порталах, выбирает свои аккаунты и открывает "Customers";
 * после теста (Cleanup) возвращает пользователя в свой аккаунт техника, выходит и удаляет письма кейса.
 */
export const test = defineTest.extend<{
  portalSwitchPage: PortalSwitchPage;
}>({
  /**
   * Готовит портал техника пользователя кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрации, приглашения и письма.
   */
  portalSwitchPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const portalPage = new PortalSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await portalPage.prepareCase();
      await use(portalPage);
    } finally {
      await portalPage.cleanUpCase();
    }
  },
});
