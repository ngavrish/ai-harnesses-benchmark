import { AppsCurrentVersionPage } from '../pages/AppsCurrentVersionPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901309-001: вход администратором в новом контексте и вкладка "APPS" до теста.
 * Cleanup кейсом не требуется: тест только читает список версий.
 */
export const test = defineTest.extend<{ appsCurrentVersionPage: AppsCurrentVersionPage }>({
  /**
   * Готовит вкладку "APPS" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  appsCurrentVersionPage: async ({ page }, use) => {
    const appsCurrentVersionPage = new AppsCurrentVersionPage(page);
    let prepareError: unknown;
    try {
      await appsCurrentVersionPage.prepareCase();
      await use(appsCurrentVersionPage);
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
