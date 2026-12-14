import { BillingInfoNoCardPage } from '../pages/BillingInfoNoCardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_NO_CARD as data } from './billingInfoNoCard.js';

/**
 * Фикстура кейса AA-901036-001: Preconditions (вход техником A, портал TECHNICIAN,
 * стартовая страница "Customers"). Cleanup кейсом не требуется: тест ничего не меняет.
 */
export const test = defineTest.extend<{
  billingInfoNoCardPage: BillingInfoNoCardPage;
}>({
  /**
   * Входит техником A и ждёт загрузки "Customers".
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoNoCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const billingInfoPage = new BillingInfoNoCardPage(page);
    await billingInfoPage.prepareCase();
    await billingInfoPage.removeLeftoverCard();
    await billingInfoPage.openCustomers();
    await use(billingInfoPage);
  },
});
