import { CloudPidsPublicApplyErrorPage } from '../pages/CloudPidsPublicApplyErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901274-001: вход администратором и вкладка "PUBLIC"
 * раздела "Cloud-Based Data For Mobile Apps".
 * Cleanup кейсом не требуется: данные не изменяются.
 */
export const test = defineTest.extend<{
  cloudPidsPublicApplyErrorPage: CloudPidsPublicApplyErrorPage;
}>({
  /**
   * Готовит вкладку "PUBLIC" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  cloudPidsPublicApplyErrorPage: async ({ page }, use) => {
    const cloudPidsPublicApplyErrorPage = new CloudPidsPublicApplyErrorPage(page);
    let prepareError: unknown;
    try {
      await cloudPidsPublicApplyErrorPage.prepareCase();
      await use(cloudPidsPublicApplyErrorPage);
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
