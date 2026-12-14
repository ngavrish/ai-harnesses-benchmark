import { EcuEditorReleaseNotesPage } from '../pages/EcuEditorReleaseNotesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/** Тайм-аут теста: открытие редактора на стенде бывает дольше минуты. */
const TEST_TIMEOUT_MS = 600000;

/**
 * Фикстура кейса AA-900697-001: вход техником A, проверка данных профиля и страница
 * "ECU Profiles" до теста; закрытие ECU Editor без сохранения после теста.
 */
export const test = defineTest.extend<{ releaseNotesPage: EcuEditorReleaseNotesPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте для увеличенного тайм-аута.
   */
  releaseNotesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(TEST_TIMEOUT_MS);
    const releaseNotesPage = new EcuEditorReleaseNotesPage(page);
    let prepareError: unknown;
    try {
      await releaseNotesPage.prepareCase();
      await use(releaseNotesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => releaseNotesPage.cleanUpCase(),
      ]);
    }
  },
});
