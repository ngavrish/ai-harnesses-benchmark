import { CloudPidsSizeErrorPage } from '../pages/CloudPidsSizeErrorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901268-001: тестовый архив 301 MB, вход администратором
 * и вкладка "PUBLIC" раздела "Cloud-Based Data For Mobile Apps".
 * Данные стенда не меняются ("Submit" не нажимается); Cleanup удаляет только локальный архив.
 */
export const test = defineTest.extend<{ cloudPidsSizeErrorPage: CloudPidsSizeErrorPage }>({
  /**
   * Готовит вкладку "PUBLIC" администратора и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  cloudPidsSizeErrorPage: async ({ page }, use) => {
    const cloudPidsSizeErrorPage = new CloudPidsSizeErrorPage(page);
    let prepareError: unknown;
    try {
      await cloudPidsSizeErrorPage.prepareCase();
      await use(cloudPidsSizeErrorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => cloudPidsSizeErrorPage.removeTestArchive(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
