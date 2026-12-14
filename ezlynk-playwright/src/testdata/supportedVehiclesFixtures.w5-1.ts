import { SupportedVehiclesPage } from '../pages/SupportedVehiclesPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901114-001: вход техником A и загрузка стартовой страницы "Customers" до теста.
 * Cleanup кейсом не требуется: тест только читает данные.
 */
export const test = defineTest.extend<{ supportedVehiclesPage: SupportedVehiclesPage }>({
  /**
   * Готовит стартовую страницу техника и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  supportedVehiclesPage: async ({ page }, use) => {
    const supportedVehiclesPage = new SupportedVehiclesPage(page);
    let prepareError: unknown;
    try {
      await supportedVehiclesPage.prepareCase();
      await use(supportedVehiclesPage);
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
