import { EcuProfileDraftEditorPage } from '../pages/EcuProfileDraftEditorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DRAFT_EDITOR } from './ecuProfileDraftEditor.js';

/**
 * Фикстура кейса AA-900677-001: вход техником A, собственный draft-профиль и страница
 * "ECU Profiles" до теста; закрытие ECU Editor и удаление draft-профиля этого прогона после теста.
 */
export const test = defineTest.extend<{ draftEditorPage: EcuProfileDraftEditorPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: редактор открывается дважды, это бывает дольше минуты.
   */
  draftEditorPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DRAFT_EDITOR.testTimeoutMs);
    const draftEditorPage = new EcuProfileDraftEditorPage(page);
    let prepareError: unknown;
    try {
      await draftEditorPage.prepareCase();
      await use(draftEditorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftEditorPage.cleanUpCase(),
      ]);
    }
  },
});
