import { OsReleaseDateSortPage } from '../pages/OsReleaseDateSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901324-001: вход администратором в новом контексте и вкладка
 * "OPERATING SYSTEM" устройства "bengal" до теста. Cleanup кейсом не требуется: тест только
 * меняет сортировку списка в своём контексте браузера и не изменяет данные стенда.
 */
export const test = defineTest.extend<{ osReleaseDateSortPage: OsReleaseDateSortPage }>({
  /**
   * Готовит вкладку "OPERATING SYSTEM" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  osReleaseDateSortPage: async ({ page }, use) => {
    const osReleaseDateSortPage = new OsReleaseDateSortPage(page);
    let prepareError: unknown;
    try {
      await osReleaseDateSortPage.prepareCase();
      await use(osReleaseDateSortPage);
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
