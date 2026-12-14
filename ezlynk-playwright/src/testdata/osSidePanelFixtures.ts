import { OsSidePanelPage } from '../pages/OsSidePanelPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901321-001: вход администратором в новом контексте и вкладка
 * "OPERATING SYSTEM" до теста. Cleanup кейсом не требуется: тест только читает список и панель.
 */
export const test = defineTest.extend<{ osSidePanelPage: OsSidePanelPage }>({
  /**
   * Готовит вкладку "OPERATING SYSTEM" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  osSidePanelPage: async ({ page }, use) => {
    const osSidePanelPage = new OsSidePanelPage(page);
    let prepareError: unknown;
    try {
      await osSidePanelPage.prepareCase();
      await use(osSidePanelPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
