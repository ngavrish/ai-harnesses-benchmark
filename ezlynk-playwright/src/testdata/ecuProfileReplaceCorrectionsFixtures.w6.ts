import { EcuProfileReplaceCorrectionsPage } from '../pages/EcuProfileReplaceCorrectionsPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_CORRECTIONS } from './ecuProfileReplaceCorrections.w6.js';

/**
 * Фикстура кейса AA-900526-001: вход техником A, скачанные BIN-файлы и свежий public-профиль
 * "AA-900526 source" (с меткой прогона) на вкладке INFO до теста; удаление профилей прогона и файлов после теста.
 */
export const test = defineTest.extend<{
  replaceCorrectionsPage: EcuProfileReplaceCorrectionsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: скачивание, публикация и удаление бывают дольше минуты.
   */
  replaceCorrectionsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_CORRECTIONS.testTimeoutMs);
    const replaceCorrectionsPage = new EcuProfileReplaceCorrectionsPage(page);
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
