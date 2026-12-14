import { EcuProfileReadOnlyEditorPage } from '../pages/EcuProfileReadOnlyEditorPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_READ_ONLY_EDITOR } from './ecuProfileReadOnlyEditor.w7.js';

/**
 * Фикстура кейса AA-900674-001: вход техником A и страница "ECU Profiles" до теста;
 * закрытие ECU Editor без сохранения после теста.
 */
export const test = defineTest.extend<{ readOnlyEditorPage: EcuProfileReadOnlyEditorPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: открытие редактора на стенде бывает дольше минуты.
   */
  readOnlyEditorPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_READ_ONLY_EDITOR.testTimeoutMs);
    const readOnlyEditorPage = new EcuProfileReadOnlyEditorPage(page);
    let prepareError: unknown;
    try {
      await readOnlyEditorPage.prepareCase();
      await use(readOnlyEditorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => readOnlyEditorPage.cleanUpCase(),
      ]);
    }
  },
});
