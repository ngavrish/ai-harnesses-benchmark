import { AutoLynkQueueSortPage } from '../pages/AutoLynkQueueSortPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900894-001: вход техником A и вкладка "QUEUE" до теста,
 * Cleanup после теста — вернуть исходную сортировку списка.
 */
export const test = defineTest.extend<{ autoLynkQueueSortPage: AutoLynkQueueSortPage }>({
  /**
   * Готовит вкладку QUEUE, после теста возвращает сортировку и пробрасывает ошибки.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkQueueSortPage: async ({ page, browser }, use) => {
    const autoLynkQueueSortPage = new AutoLynkQueueSortPage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkQueueSortPage.prepareCase();
      await use(autoLynkQueueSortPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkQueueSortPage.restoreSort(),
      ]);
    }
  },
});
