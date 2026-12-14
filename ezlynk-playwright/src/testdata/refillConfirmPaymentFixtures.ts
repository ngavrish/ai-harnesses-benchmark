import { RefillConfirmPaymentPage } from '../pages/RefillConfirmPaymentPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_CONFIRM_PAYMENT as data } from './refillConfirmPayment.js';

/**
 * Фикстура кейса AA-901031-001: Preconditions до теста и Cleanup (закрыть мастер,
 * удалить карту, добавленную прогоном) после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ refillConfirmPaymentPage: RefillConfirmPaymentPage }>({
  /**
   * Готовит мастер "Refill balance" техника A на шаге "2. SPECIFY PAYMENT INFO";
   * после теста закрывает мастер и удаляет свою карту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillConfirmPaymentPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const refillPage = new RefillConfirmPaymentPage(page);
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
        () => refillPage.deleteCaseCard(),
      ]);
    }
  },
});
