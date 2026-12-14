import { CloudPidsExtensionErrorPage } from '../pages/CloudPidsExtensionErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901267-001: вход администратором и вкладка "PUBLIC"
 * раздела "Cloud-Based Data For Mobile Apps".
 * Cleanup кейсом не требуется: файл создаётся в памяти, "Submit" не нажимается.
 */
export const test = defineTest.extend<{ cloudPidsExtensionErrorPage: CloudPidsExtensionErrorPage }>(
  {
    /**
     * Готовит вкладку "PUBLIC" администратора и пробрасывает ошибку подготовки.
     * @param fixtures — Браузерная страница теста.
     * @param use — Выполняет тест с подготовленной страницей.
     */
    cloudPidsExtensionErrorPage: async ({ page }, use) => {
      const cloudPidsExtensionErrorPage = new CloudPidsExtensionErrorPage(page);
      let prepareError: unknown;
      try {
        await cloudPidsExtensionErrorPage.prepareCase();
        await use(cloudPidsExtensionErrorPage);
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
  },
);
