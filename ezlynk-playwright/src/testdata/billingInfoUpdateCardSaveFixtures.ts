import { BillingInfoUpdateCardSavePage } from '../pages/BillingInfoUpdateCardSavePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901042-001: Preconditions (вход техником A, "Billing Info", карта для кейса,
 * открытое окно "UPDATE CARD") и Cleanup (закрыть окно, если открыто, удалить карту).
 */
export const test = defineTest.extend<{
  billingInfoUpdateCardSavePage: BillingInfoUpdateCardSavePage;
}>({
  /**
   * Входит техником A, привязывает карту и открывает "UPDATE CARD"; после теста удаляет карту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoUpdateCardSavePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(BILLING_INFO_ADD_CARD.testTimeoutMs);
    const saveCardPage = new BillingInfoUpdateCardSavePage(page);
    try {
      await saveCardPage.openUpdateCardModal();
      await use(saveCardPage);
    } finally {
      await saveCardPage.removeCaseCard();
    }
  },
});
