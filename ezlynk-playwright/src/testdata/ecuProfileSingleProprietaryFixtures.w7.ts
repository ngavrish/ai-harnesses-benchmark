import { EcuProfileSingleProprietaryPage } from '../pages/EcuProfileSingleProprietaryPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SINGLE_PROPRIETARY } from './ecuProfileSingleProprietary.w7.js';

/**
 * Фикстура кейса AA-900429-001: вход техником A, скачанный ECM-файл и визард на шаге
 * "4. Select configuration" до теста; закрытие меню 3dot, удаление профиля и файла после теста.
 */
export const test = defineTest.extend<{
  singleProprietaryPage: EcuProfileSingleProprietaryPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  singleProprietaryPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SINGLE_PROPRIETARY.testTimeoutMs);
    const singleProprietaryPage = new EcuProfileSingleProprietaryPage(page);
    let prepareError: unknown;
    try {
      await singleProprietaryPage.prepareSingleProprietaryCase();
      await use(singleProprietaryPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => singleProprietaryPage.cleanUpSingleProprietaryCase(),
      ]);
    }
  },
});
