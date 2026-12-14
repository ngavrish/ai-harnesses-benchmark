import { EcuProfileCalIdSortPage } from '../pages/EcuProfileCalIdSortPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAL_ID_SORT } from './ecuProfileCalIdSort.js';

/**
 * Фикстура кейса AA-900257-001: вход техником A, вкладка "ECU Profiles" (PUBLIC), отсортированная
 * по "Cal ID" по убыванию, со всеми загруженными папками; данные стенда не меняются,
 * очистка не нужна.
 */
export const test = defineTest.extend<{ calIdSortPage: EcuProfileCalIdSortPage }>({
  /**
   * Готовит вкладку PUBLIC с сортировкой "Cal ID" по убыванию и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  calIdSortPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAL_ID_SORT.testTimeoutMs);
    const calIdSortPage = new EcuProfileCalIdSortPage(page);
    let prepareError: unknown;
    try {
      await calIdSortPage.prepareCase();
      await use(calIdSortPage);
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
