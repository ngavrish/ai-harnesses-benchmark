import { EmployeeCcpaMenuLinkOrderPage } from '../pages/EmployeeCcpaMenuLinkOrderPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { EMPLOYEE_CCPA_MENU_LINK_ORDER as data } from './employeeCcpaMenuLinkOrder.js';

/**
 * Фикстура кейса AA-901121-001: до теста (Preconditions) готовит эмплои техника A и открывает
 * стартовую страницу; после теста (Cleanup) закрывает меню пользователя и удаляет письма-приглашения.
 */
export const test = defineTest.extend<{ ccpaMenuLinkOrderPage: EmployeeCcpaMenuLinkOrderPage }>({
  /**
   * Готовит стартовую страницу эмплои и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на приглашение и письмо.
   */
  ccpaMenuLinkOrderPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const ccpaMenuLinkOrderPage = new EmployeeCcpaMenuLinkOrderPage(page);
    try {
      await ccpaMenuLinkOrderPage.prepareCase();
      await use(ccpaMenuLinkOrderPage);
    } finally {
      await ccpaMenuLinkOrderPage.cleanUpCase();
    }
  },
});
