import { CloudPidsRestrictedExtensionErrorPage } from '../pages/CloudPidsRestrictedExtensionErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901278-002: вход администратором, вкладка "RESTRICTED" раздела
 * "Cloud-Based Data For Mobile Apps" и открытое окно "1. ADD RESTRICTED CONFIGURATION".
 * Cleanup закрывает визард кнопкой "Cancel" без сохранения.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedExtensionErrorPage: CloudPidsRestrictedExtensionErrorPage;
}>({
  /**
   * Готовит открытый визард, выполняет Cleanup и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  cloudPidsRestrictedExtensionErrorPage: async ({ page }, use) => {
    const cloudPidsRestrictedExtensionErrorPage = new CloudPidsRestrictedExtensionErrorPage(page);
    let prepareError: unknown;
    try {
      await cloudPidsRestrictedExtensionErrorPage.prepareCase();
      await use(cloudPidsRestrictedExtensionErrorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => cloudPidsRestrictedExtensionErrorPage.closeWizard(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
