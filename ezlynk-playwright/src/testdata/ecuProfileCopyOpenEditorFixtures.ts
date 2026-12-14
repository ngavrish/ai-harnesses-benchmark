import { EcuProfileCopyOpenEditorPage } from '../pages/EcuProfileCopyOpenEditorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_OPEN_EDITOR } from './ecuProfileCopyOpenEditor.js';

/**
 * Фикстура кейса AA-900478-001: вход техником A, уборка остатков и корень PUBLIC Cal ID до теста;
 * закрытие ECU Editor и удаление копии через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ copyOpenEditorPage: EcuProfileCopyOpenEditorPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование и удаление бывают дольше нескольких минут.
   */
  copyOpenEditorPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPY_OPEN_EDITOR.testTimeoutMs);
    const copyOpenEditorPage = new EcuProfileCopyOpenEditorPage(page);
    let prepareError: unknown;
    try {
      await copyOpenEditorPage.prepareCopyOpenEditorCase();
      await use(copyOpenEditorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyOpenEditorPage.cleanUpCopyOpenEditorCase(),
      ]);
    }
  },
});
