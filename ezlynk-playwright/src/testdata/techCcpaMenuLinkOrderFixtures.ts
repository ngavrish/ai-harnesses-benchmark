import { TechCcpaMenuLinkOrderPage } from '../pages/TechCcpaMenuLinkOrderPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-901120-001: до теста (Preconditions) вход техником A и стартовая страница;
 * после теста (Cleanup) закрывает меню пользователя. Данные кейс не меняет.
 */
export const test = defineTest.extend<{ ccpaMenuLinkOrderPage: TechCcpaMenuLinkOrderPage }>({
  /**
   * Готовит стартовую страницу техника A и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  ccpaMenuLinkOrderPage: async ({ page }, use) => {
    const ccpaMenuLinkOrderPage = new TechCcpaMenuLinkOrderPage(page);
    try {
      await ccpaMenuLinkOrderPage.prepareCase();
      await use(ccpaMenuLinkOrderPage);
    } finally {
      await ccpaMenuLinkOrderPage.closeUserMenu();
    }
  },
});
