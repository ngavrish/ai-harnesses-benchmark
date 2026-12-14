import { CcpaMenuLinkOrderPage } from '../pages/CcpaMenuLinkOrderPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';

/**
 * Фикстура кейса AA-901119-001: до теста (Preconditions) вход сотрудником поддержки и стартовая
 * страница; после теста (Cleanup) закрывает меню пользователя. Данные кейс не меняет.
 */
export const test = defineTest.extend<{ ccpaMenuLinkOrderPage: CcpaMenuLinkOrderPage }>({
  /**
   * Готовит стартовую страницу сотрудника поддержки и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  ccpaMenuLinkOrderPage: async ({ page }, use) => {
    const ccpaMenuLinkOrderPage = new CcpaMenuLinkOrderPage(page);
    try {
      await ccpaMenuLinkOrderPage.prepareCase();
      await use(ccpaMenuLinkOrderPage);
    } finally {
      await ccpaMenuLinkOrderPage.closeUserMenu();
    }
  },
});
