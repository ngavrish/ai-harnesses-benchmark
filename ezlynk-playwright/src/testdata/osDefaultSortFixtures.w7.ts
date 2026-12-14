import { OsDefaultSortPage } from '../pages/OsDefaultSortPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901320-001: вход администратором в новом контексте и вкладка
 * "OPERATING SYSTEM" до теста. Cleanup кейсом не требуется: тест только читает список версий.
 */
export const test = defineTest.extend<{ osDefaultSortPage: OsDefaultSortPage }>({
  /**
   * Готовит вкладку "OPERATING SYSTEM" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  osDefaultSortPage: async ({ page }, use) => {
    const osDefaultSortPage = new OsDefaultSortPage(page);
    let prepareError: unknown;
    try {
      await osDefaultSortPage.prepareCase();
      await use(osDefaultSortPage);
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
