import { ReleaseNotesAddPage } from '../pages/ReleaseNotesAddPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901257-001: вход администратором и вкладка CLOUD до теста;
 * Cleanup после теста — удалить запись прогона через 3dot → "Delete" → "DELETE RELEASE NOTES".
 */
export const test = defineTest.extend<{
  releaseNotesAddPage: ReleaseNotesAddPage;
}>({
  /**
   * Готовит вкладку CLOUD, после теста удаляет запись прогона и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  releaseNotesAddPage: async ({ page }, use) => {
    const releaseNotesAddPage = new ReleaseNotesAddPage(page);
    let prepareError: unknown;
    try {
      await releaseNotesAddPage.prepareAddCase();
      await use(releaseNotesAddPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => releaseNotesAddPage.removeRunNotes(),
      ]);
    }
  },
});
