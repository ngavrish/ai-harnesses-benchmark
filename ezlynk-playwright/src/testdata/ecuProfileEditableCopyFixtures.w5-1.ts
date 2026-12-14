import { EcuProfileEditableCopyPage } from '../pages/EcuProfileEditableCopyPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_EDITABLE_COPY } from './ecuProfileEditableCopy.w5-1.js';

/**
 * Фикстура кейса AA-900675-001: вход техником A и страница "ECU Profiles" до теста;
 * удаление созданной копии после теста.
 */
export const test = defineTest.extend<{ editableCopyPage: EcuProfileEditableCopyPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: загрузка ECU Editor бывает дольше минуты.
   */
  editableCopyPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_EDITABLE_COPY.testTimeoutMs);
    const editableCopyPage = new EcuProfileEditableCopyPage(page);
    let prepareError: unknown;
    try {
      await editableCopyPage.prepareCase();
      await use(editableCopyPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editableCopyPage.cleanUpCase(),
      ]);
    }
  },
});
