import { EcuProfileEmptyCalIdPage } from '../pages/EcuProfileEmptyCalIdPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_EMPTY_CAL_ID } from './ecuProfileEmptyCalId.w5.js';

/**
 * Фикстура кейса AA-900271-001: вход техником A, выбор первой пустой папки Cal ID на вкладках PUBLIC
 * и DRAFT и вкладка PUBLIC раздела "ECU Profiles" до теста; данные стенда не меняются, очистка не нужна.
 */
export const test = defineTest.extend<{ emptyCalIdPage: EcuProfileEmptyCalIdPage }>({
  /**
   * Готовит вкладку PUBLIC с выбранными пустыми папками и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: подготовка может прокручивать списки Cal ID.
   */
  emptyCalIdPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_EMPTY_CAL_ID.testTimeoutMs);
    const emptyCalIdPage = new EcuProfileEmptyCalIdPage(page);
    let prepareError: unknown;
    try {
      await emptyCalIdPage.prepareCase();
      await use(emptyCalIdPage);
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
