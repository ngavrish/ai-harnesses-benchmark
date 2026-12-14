import { EcuProfileOpenInEditorTogglePage } from '../pages/EcuProfileOpenInEditorTogglePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OPEN_IN_EDITOR_TOGGLE } from './ecuProfileOpenInEditorToggle.w6.js';

/**
 * Фикстура кейса AA-900421-001: вход техником A, ECM-файл и визард "Create ECU Profile" на шаге
 * "6. Create as" (DRAFT, "Open in Editor" включён) до теста; закрытие визарда и удаление файла после теста.
 */
export const test = defineTest.extend<{
  openInEditorTogglePage: EcuProfileOpenInEditorTogglePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора и тайм-аут.
   */
  openInEditorTogglePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OPEN_IN_EDITOR_TOGGLE.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const togglePage = new EcuProfileOpenInEditorTogglePage(page, attempt);
    let prepareError: unknown;
    try {
      await togglePage.prepareOpenInEditorToggleCase();
      await use(togglePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => togglePage.cleanUpOpenInEditorToggleCase(),
      ]);
    }
  },
});
