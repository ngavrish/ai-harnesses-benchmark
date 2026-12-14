import { OsVersionNotesPage } from '../pages/OsVersionNotesPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { OS_VERSION_NOTES as data } from './osVersionNotes.js';

/**
 * Фикстура кейса AA-901325-001: Preconditions до теста и Cleanup (исходные заметки версии ОС)
 * после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ osVersionNotesPage: OsVersionNotesPage }>({
  /**
   * Открывает вкладку "OPERATING SYSTEM" администратором и фиксирует исходные заметки версии ОС;
   * после теста возвращает их на боковой панели.
   * @param fixtures — Браузерная страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  osVersionNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const notesPage = new OsVersionNotesPage(page);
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
