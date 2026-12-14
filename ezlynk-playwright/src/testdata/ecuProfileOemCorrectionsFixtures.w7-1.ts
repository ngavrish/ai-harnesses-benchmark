import { EcuProfileOemCorrectionsPage } from '../pages/EcuProfileOemCorrectionsPage.w7-1.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OEM_CORRECTIONS } from './ecuProfileOemCorrections.w7.js';

/**
 * Фикстура кейса AA-900412-001: вход техником A, скачанные ECM/TCM-файлы и визард на шаге
 * "3. Upload binary files" с обоими файлами до теста; закрытие визарда и удаление файлов после теста.
 */
export const test = defineTest.extend<{ oemCorrectionsPage: EcuProfileOemCorrectionsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  oemCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OEM_CORRECTIONS.testTimeoutMs);
    const oemCorrectionsPage = new EcuProfileOemCorrectionsPage(page);
    let prepareError: unknown;
    try {
      await oemCorrectionsPage.prepareOemCorrectionsCase();
      await use(oemCorrectionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => oemCorrectionsPage.cleanUpOemCorrectionsCase(),
      ]);
    }
  },
});
