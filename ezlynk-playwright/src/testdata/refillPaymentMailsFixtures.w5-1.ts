import { RefillPaymentMailsPage } from '../pages/RefillPaymentMailsPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_PAYMENT_MAILS as data } from './refillPaymentMails.w5.js';

/**
 * Фикстура кейса AA-901035-001: Preconditions (логин и аккаунт техника прогона, карта прогона,
 * окно "1. ADD TOKENS") до теста и Cleanup (письма об оплате и подтверждения, карта) после него,
 * в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ refillPaymentMailsPage: RefillPaymentMailsPage }>({
  /**
   * Готовит окно "1. ADD TOKENS" техника прогона и после теста убирает его данные.
   * @param fixtures — Страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста: тайм-аут, номер повтора и попытки.
   */
  refillPaymentMailsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const refillPage = new RefillPaymentMailsPage(page);
    let prepareError: unknown;
    try {
      await refillPage.prepareRefill(testInfo.repeatEachIndex + testInfo.retry * 100);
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
        () => refillPage.deletePaymentMails(),
        () => refillPage.deleteConfirmMails(),
      ]);
    }
  },
});
