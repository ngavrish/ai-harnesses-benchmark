import { SharedRateRowHoverPage } from '../pages/SharedRateRowHoverPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900849-001: вход техником A, "Sharing To Techs" → запись техника B → Cal ID
 * F_SUPERDUTY_1112_67LCA (стартовая страница кейса — экран отдельной шары). Cleanup не требуется:
 * тест только читает данные.
 */
export const test = defineTest.extend<{
  sharedRateRowHoverPage: SharedRateRowHoverPage;
}>({
  /**
   * Готовит экран отдельной шары со строкой рейт-тега кейса и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedRateRowHoverPage: async ({ page }, use) => {
    const sharedRateRowHoverPage = new SharedRateRowHoverPage(page);
    let prepareError: unknown;
    try {
      await sharedRateRowHoverPage.prepareCase();
      await sharedRateRowHoverPage.openSharingToTechsWithList();
      await sharedRateRowHoverPage.openTechnicianShares();
      await sharedRateRowHoverPage.waitForCalIdCell();
      await sharedRateRowHoverPage.openCalIdShare();
      await sharedRateRowHoverPage.waitForRateRow();
      await use(sharedRateRowHoverPage);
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
