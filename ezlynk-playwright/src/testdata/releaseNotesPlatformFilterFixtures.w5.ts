import { ReleaseNotesPlatformFilterPage } from '../pages/ReleaseNotesPlatformFilterPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901255-001: вход администратором и раздел "Release Notes (What's New)" до теста,
 * Cleanup после теста — вернуть на вкладке CLOUD значение "All platforms".
 */
export const test = defineTest.extend<{
  releaseNotesPlatformFilterPage: ReleaseNotesPlatformFilterPage;
}>({
  /**
   * Готовит раздел "Release Notes (What's New)", после теста очищает фильтр CLOUD и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  releaseNotesPlatformFilterPage: async ({ page }, use) => {
    const releaseNotesPlatformFilterPage = new ReleaseNotesPlatformFilterPage(page);
    let prepareError: unknown;
    try {
      await releaseNotesPlatformFilterPage.prepareCase();
      await use(releaseNotesPlatformFilterPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => releaseNotesPlatformFilterPage.clearCloudFilter(),
      ]);
    }
  },
});
