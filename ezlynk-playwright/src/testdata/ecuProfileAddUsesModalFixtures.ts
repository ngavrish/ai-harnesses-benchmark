import { EcuProfileAddUsesModalPage } from '../pages/EcuProfileAddUsesModalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ADD_USES_MODAL as data } from './ecuProfileAddUsesModal.js';

/**
 * Фикстура кейса AA-900359-001: вкладка "TECH-TO-TECH SHARING" собственной копии техника A,
 * расшаренной технику B с 2 uses. Cleanup: окно "Add uses" без "Submit", шара, копия и uses техника B.
 */
export const test = defineTest.extend<{
  addUsesModalPage: EcuProfileAddUsesModalPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой "TECH-TO-TECH SHARING".
   * @param testInfo — Сведения о тесте: копирование, публикация и шара бывают дольше минуты.
   */
  addUsesModalPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const addUsesModalPage = new EcuProfileAddUsesModalPage(page);
    let failure: unknown;
    try {
      await addUsesModalPage.prepareAddUsesModalCase();
      await use(addUsesModalPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => addUsesModalPage.cleanUpAddUsesModalCase(),
      ]);
    }
  },
});
