import { SharedByMeTechnicianSharesPage } from '../pages/SharedByMeTechnicianSharesPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900837-001: вход техником A, открытие "Sharing To Techs" и чтение записи техника B
 * из списка "SHARED BY ME" до теста. Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{
  sharedByMeTechnicianSharesPage: SharedByMeTechnicianSharesPage;
}>({
  /**
   * Готовит страницу "Sharing To Techs" с видимой кнопкой "New share" и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedByMeTechnicianSharesPage: async ({ page }, use) => {
    const sharedByMeTechnicianSharesPage = new SharedByMeTechnicianSharesPage(page);
    let prepareError: unknown;
    try {
      await sharedByMeTechnicianSharesPage.prepareCase();
      await sharedByMeTechnicianSharesPage.openSharingToTechsWithList();
      await sharedByMeTechnicianSharesPage.waitFor(sharedByMeTechnicianSharesPage.newShareButton);
      await use(sharedByMeTechnicianSharesPage);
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
