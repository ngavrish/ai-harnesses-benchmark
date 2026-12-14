import { CalIdShareScreenPage } from '../pages/CalIdShareScreenPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900845-001: вход техником A, "Sharing To Techs" из бокового меню и запись техника B
 * (стартовая страница кейса — список шар техника B). Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  calIdShareScreenPage: CalIdShareScreenPage;
}>({
  /**
   * Готовит список шар техника B и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  calIdShareScreenPage: async ({ page }, use) => {
    const calIdShareScreenPage = new CalIdShareScreenPage(page);
    let prepareError: unknown;
    try {
      await calIdShareScreenPage.prepareCase();
      await calIdShareScreenPage.openSharingToTechsWithList();
      await calIdShareScreenPage.openTechnicianShares();
      await calIdShareScreenPage.waitForCalIdCell();
      await use(calIdShareScreenPage);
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
