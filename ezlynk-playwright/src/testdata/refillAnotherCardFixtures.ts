import { RefillAnotherCardPage } from '../pages/RefillAnotherCardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_ANOTHER_CARD as data } from './refillAnotherCard.js';

/**
 * Фикстура кейса AA-901032-001: Preconditions до теста и Cleanup (закрыть мастер, удалить вторую карту
 * или вернуть исходную активную карту, удалить карту прогона) после него, в том числе после ошибки.
 */
export const test = defineTest.extend<{ refillAnotherCardPage: RefillAnotherCardPage }>({
  /**
   * Готовит мастер "Refill balance" техника A на шаге "2. SPECIFY PAYMENT INFO";
   * после теста закрывает мастер и возвращает активную карту в исходное состояние.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillAnotherCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const refillPage = new RefillAnotherCardPage(page);
    let prepareError: unknown;
    try {
      await refillPage.prepareCase();
      await use(refillPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => refillPage.closeWizard(),
        () => refillPage.restoreActiveCard(),
      ]);
    }
  },
});
