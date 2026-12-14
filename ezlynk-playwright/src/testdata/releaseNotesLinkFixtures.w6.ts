import { ReleaseNotesLinkPage } from '../pages/ReleaseNotesLinkPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901259-001: вход администратором, вкладка CLOUD и тестовая запись до теста;
 * Cleanup после теста — удалить запись прогона через 3dot → "Delete" → "DELETE RELEASE NOTES".
 */
export const test = defineTest.extend<{
  releaseNotesLinkPage: ReleaseNotesLinkPage;
}>({
  /**
   * Готовит вкладку CLOUD с тестовой записью, после теста удаляет запись прогона и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  releaseNotesLinkPage: async ({ page }, use) => {
    const releaseNotesLinkPage = new ReleaseNotesLinkPage(page);
    let prepareError: unknown;
    try {
      await releaseNotesLinkPage.prepareEditCase();
      await use(releaseNotesLinkPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => releaseNotesLinkPage.removeRunNotes(),
      ]);
    }
  },
});
