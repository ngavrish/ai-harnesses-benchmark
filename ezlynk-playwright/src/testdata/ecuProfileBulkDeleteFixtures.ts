import { EcuProfileBulkDeletePage } from '../pages/EcuProfileBulkDeletePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900572-001: вход техником A и три пустые тестовые папки в корне Cal ID до теста;
 * после теста закрытие окна удаления и удаление оставшихся папок прогона (если сценарий прервался).
 */
export const test = defineTest.extend<{ bulkDeletePage: EcuProfileBulkDeletePage }>({
  /**
   * Готовит корень Cal ID кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  bulkDeletePage: async ({ page }, use) => {
    const bulkDeletePage = new EcuProfileBulkDeletePage(page);
    try {
      await bulkDeletePage.prepareBulkDelete();
      await use(bulkDeletePage);
    } finally {
      await cleanUpAll([
        () => bulkDeletePage.closeDeleteModalIfOpen(),
        () => bulkDeletePage.removeRemainingFolders(),
      ]);
    }
  },
});
