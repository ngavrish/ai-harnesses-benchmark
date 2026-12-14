import { BillingInfoDeleteCardConfirmPage } from '../pages/BillingInfoDeleteCardConfirmPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901044-001: Preconditions (вход техником A, "Billing Info", карта для кейса,
 * окно "DELETE THIS CARD?") и страховочный Cleanup (удаление карты кейса, если сценарий
 * не удалил её сам).
 */
export const test = defineTest.extend<{
  billingInfoDeleteCardConfirmPage: BillingInfoDeleteCardConfirmPage;
}>({
  /**
   * Входит техником A, привязывает карту и открывает "DELETE THIS CARD?"; после теста
   * удаляет карту, если она осталась.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoDeleteCardConfirmPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(BILLING_INFO_ADD_CARD.testTimeoutMs);
    const deleteCardPage = new BillingInfoDeleteCardConfirmPage(page);
    try {
      await deleteCardPage.openDeleteCardModal();
      await use(deleteCardPage);
    } finally {
      await deleteCardPage.deleteCaseCard();
    }
  },
});
