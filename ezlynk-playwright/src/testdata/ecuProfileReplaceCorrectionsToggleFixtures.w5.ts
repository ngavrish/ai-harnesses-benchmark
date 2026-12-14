import { EcuProfileReplaceCorrectionsTogglePage } from '../pages/EcuProfileReplaceCorrectionsTogglePage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_CORRECTIONS_TOGGLE } from './ecuProfileReplaceCorrectionsToggle.w5.js';

/**
 * Фикстура кейса AA-900521-001: вход техником A, скачанные ECM- и TCM-файлы, визард замены профиля
 * на шаге "2. Upload binary files" до теста; закрытие визарда и удаление файлов после теста.
 */
export const test = defineTest.extend<{
  replaceCorrectionsPage: EcuProfileReplaceCorrectionsTogglePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  replaceCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_CORRECTIONS_TOGGLE.testTimeoutMs);
    const replaceCorrectionsPage = new EcuProfileReplaceCorrectionsTogglePage(page);
    let prepareError: unknown;
    try {
      await replaceCorrectionsPage.prepareReplaceCorrectionsCase();
      await use(replaceCorrectionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceCorrectionsPage.cleanUpReplaceCorrectionsCase(),
      ]);
    }
  },
});
