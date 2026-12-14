import { BillingInfoAddCardPage } from '../pages/BillingInfoAddCardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD as data } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901038-001: Preconditions (вход техником A, страница "Billing Info"
 * без карты) и Cleanup (закрыть окно "ADD NEW CARD" без сохранения).
 */
export const test = defineTest.extend<{
  billingInfoAddCardPage: BillingInfoAddCardPage;
}>({
  /**
   * Входит техником A, открывает "Billing Info"; после теста закрывает окно "ADD NEW CARD".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoAddCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const billingInfoPage = new BillingInfoAddCardPage(page);
    try {
      await billingInfoPage.prepareBillingInfo();
      await use(billingInfoPage);
    } finally {
      await billingInfoPage.closeAddCardModal();
    }
  },
});
