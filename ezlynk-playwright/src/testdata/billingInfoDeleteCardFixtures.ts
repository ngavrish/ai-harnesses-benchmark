import { BillingInfoDeleteCardPage } from '../pages/BillingInfoDeleteCardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901043-001: Preconditions (вход техником A, "Billing Info", карта для кейса
 * в блоке "Active card") и Cleanup ("Delete" в окне "DELETE THIS CARD?", удаление карты кейса).
 */
export const test = defineTest.extend<{
  billingInfoDeleteCardPage: BillingInfoDeleteCardPage;
}>({
  /**
   * Входит техником A и привязывает карту для кейса; после теста удаляет карту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoDeleteCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(BILLING_INFO_ADD_CARD.testTimeoutMs);
    const deleteCardPage = new BillingInfoDeleteCardPage(page);
    try {
      await deleteCardPage.addCaseCard();
      await use(deleteCardPage);
    } finally {
      await deleteCardPage.deleteCaseCard();
    }
  },
});
