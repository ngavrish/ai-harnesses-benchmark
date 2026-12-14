import { DemoHistoryExpiredPage } from '../pages/DemoHistoryExpiredPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-900747-001: отдельная вкладка браузера техника A, в которой выполнен вход, открыта
 * страница "ECU EDITOR" demo-профиля (запись истории браузера) и стартовая страница "ECU Profiles";
 * Cleanup закрывает эту вкладку даже при ошибке. Тест ничего не создаёт и не меняет на стенде.
 */
export const test = defineTest.extend<{ demoHistoryExpiredPage: DemoHistoryExpiredPage }>({
  /**
   * Готовит вкладку кейса и выполняет Cleanup.
   * @param fixtures — Страница техника, чей браузерный контекст используется для вкладки.
   * @param use — Выполняет тест с подготовленной вкладкой.
   */
  demoHistoryExpiredPage: async ({ page }, use) => {
    const tab = await page.context().newPage();
    try {
      const demoPage = new DemoHistoryExpiredPage(tab);
      await demoPage.prepareHistory();
      await use(demoPage);
    } finally {
      await tab.close();
    }
  },
});
