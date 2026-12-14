import { ReleaseNotesEditPage } from '../pages/ReleaseNotesEditPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901258-001: вход администратором, вкладка CLOUD и тестовая запись до теста;
 * Cleanup после теста — удалить запись прогона через 3dot → "Delete" → "DELETE RELEASE NOTES".
 */
export const test = defineTest.extend<{
  releaseNotesEditPage: ReleaseNotesEditPage;
}>({
  /**
   * Готовит вкладку CLOUD с тестовой записью, после теста удаляет запись прогона и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  releaseNotesEditPage: async ({ page }, use) => {
    const releaseNotesEditPage = new ReleaseNotesEditPage(page);
    let prepareError: unknown;
    try {
      await releaseNotesEditPage.prepareEditCase();
      await use(releaseNotesEditPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => releaseNotesEditPage.removeRunNotes(),
      ]);
    }
  },
});
