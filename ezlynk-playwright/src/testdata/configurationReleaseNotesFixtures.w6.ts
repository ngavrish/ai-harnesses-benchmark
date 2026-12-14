import { ConfigurationReleaseNotesPage } from '../pages/ConfigurationReleaseNotesPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_RELEASE_NOTES as data } from './configurationReleaseNotes.w6.js';

/**
 * Фикстура кейса AA-900640-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию, задаёт исходный текст Release notes и открывает её вкладку "MAIN INFO";
 * после теста (Cleanup) возвращает исходный текст и удаляет конфигурацию.
 */
export const test = defineTest.extend<{
  configurationReleaseNotesPage: ConfigurationReleaseNotesPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён своих данных.
   */
  configurationReleaseNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const notesPage = new ConfigurationReleaseNotesPage(page, attempt);
    let prepareError: unknown;
    try {
      await notesPage.prepareCase();
      await notesPage.openOwnMainInfo();
      await use(notesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => notesPage.restoreNotes(),
        () => notesPage.deleteCustomConfig(),
      ]);
    }
  },
});
