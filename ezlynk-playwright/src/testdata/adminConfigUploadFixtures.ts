import { AdminConfigUploadPage } from '../pages/AdminConfigUploadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_CONFIG_UPLOAD as data } from './adminConfigUpload.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстуры кейса AA-901233-001.
 * Preconditions: вход администратором, раздел "Admin-Configurable Functionality", скачан исходный файл.
 * Cleanup: вернуть исходный файл конфигурации, удалить скачанные файлы.
 */
export const test = defineTest.extend<{ adminConfigUploadPage: AdminConfigUploadPage }>({
  /**
   * Готовит данные кейса, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  adminConfigUploadPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const configPage = new AdminConfigUploadPage(page, data.baseUrl);
    let failure: unknown;
    try {
      await configPage.prepareCase();
      await use(configPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => configPage.cleanCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
