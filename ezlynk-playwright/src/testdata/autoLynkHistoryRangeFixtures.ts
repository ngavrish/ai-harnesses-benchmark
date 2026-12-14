import { AutoLynkHistoryRangePage } from '../pages/AutoLynkHistoryRangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900923-001: вход техником A, вкладка "HISTORY" с интервалом 2 недели до теста,
 * Cleanup после теста — вернуть интервал "дата прогона минус 14 дней — дата прогона".
 */
export const test = defineTest.extend<{ autoLynkHistoryRangePage: AutoLynkHistoryRangePage }>({
  /**
   * Готовит вкладку HISTORY, после теста возвращает интервал и пробрасывает ошибки.
   * @param fixtures — Браузерная страница и браузер теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  autoLynkHistoryRangePage: async ({ page, browser }, use) => {
    const autoLynkHistoryRangePage = new AutoLynkHistoryRangePage(page, browser);
    let prepareError: unknown;
    try {
      await autoLynkHistoryRangePage.prepareCase();
      await use(autoLynkHistoryRangePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoLynkHistoryRangePage.cleanUpCase(),
      ]);
    }
  },
});
