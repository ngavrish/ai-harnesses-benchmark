import { EcuProfileOemToggleCorrectionsPage } from '../pages/EcuProfileOemToggleCorrectionsPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OEM_TOGGLE_CORRECTIONS } from './ecuProfileOemToggleCorrections.w5.js';

/**
 * Фикстура кейса AA-900413-001: вход техником A, скачанный ECM-файл, визард на шаге
 * "3. Upload binary files" с ECM-файлом и "Yes" до теста; закрытие визарда и удаление файла после теста.
 */
export const test = defineTest.extend<{
  toggleCorrectionsPage: EcuProfileOemToggleCorrectionsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  toggleCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OEM_TOGGLE_CORRECTIONS.testTimeoutMs);
    const toggleCorrectionsPage = new EcuProfileOemToggleCorrectionsPage(page);
    let prepareError: unknown;
    try {
      await toggleCorrectionsPage.prepareToggleCorrectionsCase();
      await use(toggleCorrectionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => toggleCorrectionsPage.cleanUpToggleCorrectionsCase(),
      ]);
    }
  },
});
