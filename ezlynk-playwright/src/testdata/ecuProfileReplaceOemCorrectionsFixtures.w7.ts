import { EcuProfileReplaceOemCorrectionsPage } from '../pages/EcuProfileReplaceOemCorrectionsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OEM_CORRECTIONS } from './ecuProfileOemCorrections.js';

/**
 * Фикстура кейса AA-900520-001: вход техником A, скачанные ECM/TCM-файлы и визард замены профиля на шаге
 * "2. Upload binary files" с обоими файлами до теста; закрытие визарда без замены и удаление файлов после теста.
 */
export const test = defineTest.extend<{
  replaceOemCorrectionsPage: EcuProfileReplaceOemCorrectionsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  replaceOemCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OEM_CORRECTIONS.testTimeoutMs);
    const replaceOemCorrectionsPage = new EcuProfileReplaceOemCorrectionsPage(page);
    let prepareError: unknown;
    try {
      await replaceOemCorrectionsPage.prepareOemCorrectionsCase();
      await use(replaceOemCorrectionsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceOemCorrectionsPage.cleanUpOemCorrectionsCase(),
      ]);
    }
  },
});
