import { EcuProfileAddUsesNegativePage } from '../pages/EcuProfileAddUsesNegativePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ADD_USES_MODAL as shareData } from './ecuProfileAddUsesModal.w8.js';

/**
 * Фикстура кейса AA-900360-001: открытое окно "Add uses" на плашке техника B собственной копии
 * техника A (Y = 3 uses). Cleanup: "Add uses" −2, шара, копия и uses техника B по "Rate X".
 */
export const test = defineTest.extend<{
  addUsesNegativePage: EcuProfileAddUsesNegativePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с открытым окном "Add uses".
   * @param testInfo — Сведения о тесте: копирование, публикация и шара бывают дольше минуты.
   */
  addUsesNegativePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(shareData.testTimeoutMs);
    const addUsesNegativePage = new EcuProfileAddUsesNegativePage(page);
    let failure: unknown;
    try {
      await addUsesNegativePage.prepareAddUsesNegativeCase();
      await use(addUsesNegativePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => addUsesNegativePage.cleanUpAddUsesNegativeCase(),
      ]);
    }
  },
});
