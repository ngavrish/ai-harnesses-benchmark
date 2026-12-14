import { EcuProfileEditableCopyRatePage } from '../pages/EcuProfileEditableCopyRatePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_EDITABLE_COPY } from './ecuProfileEditableCopy.js';

/**
 * Фикстура кейса AA-900676-001: вход техником A и страница "ECU Profiles" до теста;
 * закрытие ECU Editor и удаление копии этого прогона после теста.
 */
export const test = defineTest.extend<{ editableCopyRatePage: EcuProfileEditableCopyRatePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: открытие редактора на стенде бывает дольше минуты.
   */
  editableCopyRatePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_EDITABLE_COPY.testTimeoutMs);
    const editableCopyRatePage = new EcuProfileEditableCopyRatePage(page);
    let prepareError: unknown;
    try {
      await editableCopyRatePage.prepareCase();
      await use(editableCopyRatePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editableCopyRatePage.cleanUpCase(),
      ]);
    }
  },
});
