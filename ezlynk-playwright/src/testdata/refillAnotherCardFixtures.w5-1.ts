import { RefillAnotherCardPage } from '../pages/RefillAnotherCardPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { REFILL_ANOTHER_CARD as data } from './refillAnotherCard.w5-1.js';

/**
 * Фикстура кейса AA-901032-001: Preconditions (логин и аккаунт техника прогона, активная карта прогона,
 * баланс до платежа, окно "2. SPECIFY PAYMENT INFO") до теста и Cleanup (мастер, карты, письма)
 * после него, в том числе после ошибки подготовки или проверки.
 */
export const test = defineTest.extend<{ refillAnotherCardPage: RefillAnotherCardPage }>({
  /**
   * Готовит окно "2. SPECIFY PAYMENT INFO" техника прогона и после теста убирает его данные.
   * @param fixtures — Страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки теста: тайм-аут, номер повтора и попытки.
   */
  refillAnotherCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const refillPage = new RefillAnotherCardPage(page);
    let prepareError: unknown;
    try {
      await refillPage.prepareRefill(testInfo.repeatEachIndex + testInfo.retry * 100);
      await refillPage.openPaymentInfo();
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
