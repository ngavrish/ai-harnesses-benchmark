import { CloudPidsRestrictedSizeErrorPage } from '../pages/CloudPidsRestrictedSizeErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901278-003: тестовый архив 301 MB, вход администратором, вкладка "RESTRICTED"
 * раздела "Cloud-Based Data For Mobile Apps" и открытое окно "1. ADD RESTRICTED CONFIGURATION".
 * Cleanup закрывает визард кнопкой "Cancel" без сохранения и удаляет локальный архив.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedSizeErrorPage: CloudPidsRestrictedSizeErrorPage;
}>({
  /**
   * Готовит открытый визард, выполняет Cleanup и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  cloudPidsRestrictedSizeErrorPage: async ({ page }, use) => {
    const cloudPidsRestrictedSizeErrorPage = new CloudPidsRestrictedSizeErrorPage(page);
    let prepareError: unknown;
    try {
      await cloudPidsRestrictedSizeErrorPage.prepareCase();
      await use(cloudPidsRestrictedSizeErrorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => cloudPidsRestrictedSizeErrorPage.closeWizard(),
        () => cloudPidsRestrictedSizeErrorPage.removeTestArchive(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
