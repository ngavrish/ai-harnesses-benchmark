import { AppVersionNotesPage } from '../pages/AppVersionNotesPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { APP_VERSION_NOTES as data } from './appVersionNotes.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901315-001: Preconditions до теста и Cleanup (исходные заметки версии)
 * после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ appVersionNotesPage: AppVersionNotesPage }>({
  /**
   * Открывает вкладку "APPS" администратором и фиксирует исходные заметки версии;
   * после теста возвращает их на боковой панели.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  appVersionNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const notesPage = new AppVersionNotesPage(page);
    let prepareError: unknown;
    try {
      await notesPage.prepareCase();
      await use(notesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => notesPage.restoreOriginalNotes(),
      ]);
    }
  },
});
