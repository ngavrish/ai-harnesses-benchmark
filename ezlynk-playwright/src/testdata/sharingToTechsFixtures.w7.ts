import { SharingToTechsPage } from '../pages/SharingToTechsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900833-001: вход техником A и загрузка стартовой страницы "Customers" до теста.
 * Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{ sharingToTechsPage: SharingToTechsPage }>({
  /**
   * Готовит стартовую страницу техника и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharingToTechsPage: async ({ page }, use) => {
    const sharingToTechsPage = new SharingToTechsPage(page);
    let prepareError: unknown;
    try {
      await sharingToTechsPage.prepareCase();
      await use(sharingToTechsPage);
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
