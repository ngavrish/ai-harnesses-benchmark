import { RefillBalanceNextPaymentPage } from '../pages/RefillBalanceNextPaymentPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_BALANCE_NEXT_PAYMENT as data } from './refillBalanceNextPayment.js';

/**
 * Фикстура кейса AA-901030-001: Preconditions (вход техником A, окно "1. ADD TOKENS", 10 токенов)
 * до теста и Cleanup (закрыть открытое окно мастера крестиком без оплаты) после него,
 * в том числе после ошибки.
 */
export const test = defineTest.extend<{
  refillBalanceNextPaymentPage: RefillBalanceNextPaymentPage;
}>({
  /**
   * Входит техником A, открывает "1. ADD TOKENS" и вводит 10; после теста закрывает мастер.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  refillBalanceNextPaymentPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const nextPaymentPage = new RefillBalanceNextPaymentPage(page);
    let prepareError: unknown;
    try {
      await nextPaymentPage.prepareCase();
      await nextPaymentPage.openAddTokensWithTokens();
      await use(nextPaymentPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => nextPaymentPage.closeWizard(),
      ]);
    }
  },
});
