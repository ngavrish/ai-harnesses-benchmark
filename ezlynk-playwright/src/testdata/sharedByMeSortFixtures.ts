import { SharedByMeSortPage } from '../pages/SharedByMeSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900843-001: вход техником A, "Sharing To Techs" → запись техника B и исходная
 * сортировка его списка шар до теста; Cleanup после теста — вернуть исходную сортировку списка.
 */
export const test = defineTest.extend<{ sharedByMeSortPage: SharedByMeSortPage }>({
  /**
   * Готовит список шар техника B, после теста возвращает сортировку и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedByMeSortPage: async ({ page }, use) => {
    const sharedByMeSortPage = new SharedByMeSortPage(page);
    let prepareError: unknown;
    try {
      await sharedByMeSortPage.prepareCase();
      await sharedByMeSortPage.openSharingToTechsWithList();
      await sharedByMeSortPage.openTechnicianShares();
      await sharedByMeSortPage.rememberInitialSort();
      await use(sharedByMeSortPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sharedByMeSortPage.restoreSort(),
      ]);
    }
  },
});
