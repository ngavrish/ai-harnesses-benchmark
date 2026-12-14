import { AppsDefaultSortPage } from '../pages/AppsDefaultSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901308-001: вход администратором в новом контексте и вкладка "APPS" до теста.
 * Cleanup кейсом не требуется: тест только читает список версий.
 */
export const test = defineTest.extend<{ appsDefaultSortPage: AppsDefaultSortPage }>({
  /**
   * Готовит вкладку "APPS" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  appsDefaultSortPage: async ({ page }, use) => {
    const appsDefaultSortPage = new AppsDefaultSortPage(page);
    let prepareError: unknown;
    try {
      await appsDefaultSortPage.prepareCase();
      await use(appsDefaultSortPage);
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
