import { SharingToTechsPage } from '../pages/SharingToTechsPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейсов AA-900833-001 и AA-900834-001: вход техником A и загрузка стартовой страницы "Customers" до теста.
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
