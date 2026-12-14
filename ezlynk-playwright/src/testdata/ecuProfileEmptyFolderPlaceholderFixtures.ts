import { EcuProfileEmptyFolderPlaceholderPage } from '../pages/EcuProfileEmptyFolderPlaceholderPage.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900314-001: вход техником A и пустые папки "AA-900314 public folder" /
 * "AA-900314 draft folder" (с меткой прогона) до теста; удаление папок через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ placeholderPage: EcuProfileEmptyFolderPlaceholderPage }>({
  /**
   * Готовит папки кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  placeholderPage: async ({ page }, use) => {
    const placeholderPage = new EcuProfileEmptyFolderPlaceholderPage(page);
    let prepareError: unknown;
    try {
      await placeholderPage.prepareOwnFolders();
      await use(placeholderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => placeholderPage.deleteOwnFolders(),
      ]);
    }
  },
});
