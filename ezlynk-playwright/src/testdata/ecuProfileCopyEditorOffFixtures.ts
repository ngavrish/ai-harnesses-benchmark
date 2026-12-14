import { EcuProfileCopyEditorOffPage } from '../pages/EcuProfileCopyEditorOffPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_EDITOR_OFF } from './ecuProfileCopyEditorOff.js';

/**
 * Фикстура кейса AA-900479-001: вход техником A и папка исходного профиля до теста;
 * удаление копии через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ copyEditorOffPage: EcuProfileCopyEditorOffPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: копирование и удаление бывают дольше нескольких минут.
   */
  copyEditorOffPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPY_EDITOR_OFF.testTimeoutMs);
    const copyEditorOffPage = new EcuProfileCopyEditorOffPage(page);
    let prepareError: unknown;
    try {
      await copyEditorOffPage.prepareCopyEditorOffCase();
      await use(copyEditorOffPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copyEditorOffPage.cleanUpCopyEditorOffCase(),
      ]);
    }
  },
});
