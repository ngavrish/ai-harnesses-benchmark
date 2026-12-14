import { EcuProfileEditorAccessPage } from '../pages/EcuProfileEditorAccessPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_EDITOR_ACCESS } from './ecuProfileEditorAccess.w5-1.js';

/**
 * Фикстура кейса AA-900673-001: вход техником A, черновая копия профиля и страница "ECU Profiles"
 * до теста; исключение мапы из "Favorites", "Exit" и удаление копии после теста.
 */
export const test = defineTest.extend<{ editorAccessPage: EcuProfileEditorAccessPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: два открытия редактора бывают дольше нескольких минут.
   */
  editorAccessPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_EDITOR_ACCESS.testTimeoutMs);
    const editorAccessPage = new EcuProfileEditorAccessPage(page);
    let prepareError: unknown;
    try {
      await editorAccessPage.prepareCase();
      await use(editorAccessPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editorAccessPage.cleanUpCase(),
      ]);
    }
  },
});
