import { DemoReleaseNotesPage } from '../pages/DemoReleaseNotesPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_RELEASE_NOTES as data } from './demoReleaseNotes.js';

/**
 * Фикстура кейса AA-900756-001: вход техником A, demo-профиль создан визардом "View demo" с первой
 * не-legacy конфигурацией, его адрес записан, дисклеймер создания закрыт "Cancel". Cleanup: окно
 * "Release notes" закрывается, выход из demo-профиля кнопкой "Exit".
 */
export const test = defineTest.extend<{
  demoReleaseNotesPage: DemoReleaseNotesPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и создание demo-профиля дольше минуты.
   */
  demoReleaseNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoReleaseNotesPage = new DemoReleaseNotesPage(page);
    let prepareError: unknown;
    try {
      await demoReleaseNotesPage.prepareCase();
      await use(demoReleaseNotesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoReleaseNotesPage.cleanUpCase(),
      ]);
    }
  },
});
