import { EcuProfileOpenEditorPage } from '../pages/EcuProfileOpenEditorPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OPEN_EDITOR } from './ecuProfileOpenEditor.js';

/**
 * Фикстура кейса AA-900263-001: вход техником A и страница "ECU Profiles"; после теста закрывает
 * вкладку ECU Editor, данные стенда не меняются.
 */
export const test = defineTest.extend<{ openEditorPage: EcuProfileOpenEditorPage }>({
  /**
   * Готовит страницу "ECU Profiles", после теста закрывает лишние вкладки и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  openEditorPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OPEN_EDITOR.testTimeoutMs);
    const openEditorPage = new EcuProfileOpenEditorPage(page);
    let prepareError: unknown;
    try {
      await openEditorPage.prepareCase();
      await use(openEditorPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => openEditorPage.closeEditorTabs(),
      ]);
    }
  },
});
