import { AppsSidePanelPage } from '../pages/AppsSidePanelPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901310-001: вход администратором в новом контексте и вкладка "APPS" до теста.
 * Cleanup кейсом не требуется: тест только читает список версий и боковую панель.
 */
export const test = defineTest.extend<{ appsSidePanelPage: AppsSidePanelPage }>({
  /**
   * Готовит вкладку "APPS" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  appsSidePanelPage: async ({ page }, use) => {
    const appsSidePanelPage = new AppsSidePanelPage(page);
    let prepareError: unknown;
    try {
      await appsSidePanelPage.prepareCase();
      await use(appsSidePanelPage);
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
