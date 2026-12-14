import { SharedWithMeTechnicianSharesPage } from '../pages/SharedWithMeTechnicianSharesPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_WITH_ME_TECHNICIAN_SHARES as data } from './sharedWithMeTechnicianShares.w5.js';

/**
 * Фикстура кейса AA-900841-001: вход техником B и открытие "Sharing To Techs" из бокового меню до теста.
 * Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  sharedWithMeTechnicianSharesPage: SharedWithMeTechnicianSharesPage;
}>({
  /**
   * Готовит страницу "Sharing To Techs" техника B и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedWithMeTechnicianSharesPage: async ({ page }, use, testInfo) => {
    // Вход и загрузка списков шар на стенде занимают больше стандартных 90 с.
    testInfo.setTimeout(data.testTimeoutMs);
    const sharedWithMeTechnicianSharesPage = new SharedWithMeTechnicianSharesPage(page);
    let prepareError: unknown;
    try {
      await sharedWithMeTechnicianSharesPage.prepareCase();
      await sharedWithMeTechnicianSharesPage.openSharingToTechs();
      await use(sharedWithMeTechnicianSharesPage);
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
