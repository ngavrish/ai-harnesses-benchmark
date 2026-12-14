import { EcuProfileTabCountersPage } from '../pages/EcuProfileTabCountersPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_TAB_COUNTERS } from './ecuProfileTabCounters.js';

/**
 * Фикстура кейса AA-900254-001: вход техником A, запись столбца "ECU Profiles" вкладок PUBLIC
 * и DRAFT и возврат на "Customers" до теста; данные стенда не меняются, очистка не нужна.
 */
export const test = defineTest.extend<{ tabCountersPage: EcuProfileTabCountersPage }>({
  /**
   * Готовит страницу "Customers" с записанными суммами вкладок и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: подготовка прокручивает обе вкладки целиком.
   */
  tabCountersPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_TAB_COUNTERS.testTimeoutMs);
    const tabCountersPage = new EcuProfileTabCountersPage(page);
    let prepareError: unknown;
    try {
      await tabCountersPage.prepareCase();
      await use(tabCountersPage);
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
