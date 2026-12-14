import { CalIdDeleteSharesButtonPage } from '../pages/CalIdDeleteSharesButtonPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900877-001: вход техником A, "Sharing To Techs" из бокового меню и запись техника B
 * (стартовая страница кейса — список Cal ID техника B). Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  calIdDeleteSharesButtonPage: CalIdDeleteSharesButtonPage;
}>({
  /**
   * Готовит список Cal ID техника B и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  calIdDeleteSharesButtonPage: async ({ page }, use) => {
    const calIdDeleteSharesButtonPage = new CalIdDeleteSharesButtonPage(page);
    let prepareError: unknown;
    try {
      await calIdDeleteSharesButtonPage.prepareCase();
      await calIdDeleteSharesButtonPage.openSharingToTechsWithList();
      await calIdDeleteSharesButtonPage.openTechnicianShares();
      await use(calIdDeleteSharesButtonPage);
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
