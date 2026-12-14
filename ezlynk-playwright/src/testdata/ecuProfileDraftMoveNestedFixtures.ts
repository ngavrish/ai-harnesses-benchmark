import { EcuProfileDraftMoveNestedPage } from '../pages/EcuProfileDraftMoveNestedPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DRAFT_MOVE_NESTED } from './ecuProfileDraftMoveNested.js';

/**
 * Фикстура кейса AA-900476-001: вход техником A, папка кейса с вложенной подпапкой и draft-профиль
 * в корне DRAFT до теста; возврат профиля в корень Cal ID и удаление данных кейса после теста.
 */
export const test = defineTest.extend<{ draftMoveNestedPage: EcuProfileDraftMoveNestedPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование и удаления на стенде бывают дольше минуты.
   */
  draftMoveNestedPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DRAFT_MOVE_NESTED.testTimeoutMs);
    const draftMoveNestedPage = new EcuProfileDraftMoveNestedPage(page);
    let prepareError: unknown;
    try {
      await draftMoveNestedPage.prepareDraftMoveNestedCase();
      await use(draftMoveNestedPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftMoveNestedPage.restoreAndDeleteCaseData(),
      ]);
    }
  },
});
