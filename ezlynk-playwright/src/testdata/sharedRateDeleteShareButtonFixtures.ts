import { SharedRateDeleteShareButtonPage } from '../pages/SharedRateDeleteShareButtonPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900880-001: вход техником A, "Sharing To Techs" → запись техника B → Cal ID
 * F_SUPERDUTY_1112_67LCA (стартовая страница кейса — экран "Rates" шары). Cleanup кейсом не требуется:
 * тест только читает данные.
 */
export const test = defineTest.extend<{
  sharedRateDeleteShareButtonPage: SharedRateDeleteShareButtonPage;
}>({
  /**
   * Готовит экран рейт-тегов шары Cal ID и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedRateDeleteShareButtonPage: async ({ page }, use) => {
    const sharedRateDeleteShareButtonPage = new SharedRateDeleteShareButtonPage(page);
    let prepareError: unknown;
    try {
      await sharedRateDeleteShareButtonPage.prepareCase();
      await sharedRateDeleteShareButtonPage.openSharingToTechsWithList();
      await sharedRateDeleteShareButtonPage.openTechnicianShares();
      await sharedRateDeleteShareButtonPage.waitForCalIdCell();
      await sharedRateDeleteShareButtonPage.openCalIdShare();
      await use(sharedRateDeleteShareButtonPage);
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
