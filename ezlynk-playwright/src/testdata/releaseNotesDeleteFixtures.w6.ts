import { ReleaseNotesDeletePage } from '../pages/ReleaseNotesDeletePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901260-001: вход администратором, вкладка CLOUD и одноразовая тестовая запись до теста;
 * Cleanup после теста — удалить оставшиеся записи прогона, если сценарий не дошёл до удаления.
 */
export const test = defineTest.extend<{
  releaseNotesDeletePage: ReleaseNotesDeletePage;
}>({
  /**
   * Готовит вкладку CLOUD с тестовой записью, после теста удаляет оставшиеся записи прогона и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  releaseNotesDeletePage: async ({ page }, use) => {
    const releaseNotesDeletePage = new ReleaseNotesDeletePage(page);
    let prepareError: unknown;
    try {
      await releaseNotesDeletePage.prepareEditCase();
      await use(releaseNotesDeletePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => releaseNotesDeletePage.removeRunNotes(),
      ]);
    }
  },
});
