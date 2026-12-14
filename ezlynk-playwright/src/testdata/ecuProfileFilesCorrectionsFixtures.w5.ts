import { EcuProfileFilesCorrectionsPage } from '../pages/EcuProfileFilesCorrectionsPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_FILES_CORRECTIONS } from './ecuProfileFilesCorrections.w5.js';

/**
 * Фикстура кейса AA-900346-001: вход техником A, собственный draft-профиль с выключенным
 * "Perform file corrections" и его вкладка "BINARIES & CONFIGURATIONS" до теста; удаление профиля после.
 */
export const test = defineTest.extend<{
  filesCorrectionsPage: EcuProfileFilesCorrectionsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  filesCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_FILES_CORRECTIONS.testTimeoutMs);
    const filesCorrectionsPage = new EcuProfileFilesCorrectionsPage(page);
    let prepareError: unknown;
    try {
      await filesCorrectionsPage.prepareFilesCorrectionsCase();
      await use(filesCorrectionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => filesCorrectionsPage.cleanUpFilesCorrectionsCase(),
      ]);
    }
  },
});
