import { BillingInfoAddCardErrorsPage } from '../pages/BillingInfoAddCardErrorsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901039-001: Preconditions (вход техником A, окно "ADD NEW CARD" открыто)
 * и Cleanup (закрыть окно "ADD NEW CARD" без сохранения).
 */
export const test = defineTest.extend<{
  billingInfoAddCardErrorsPage: BillingInfoAddCardErrorsPage;
}>({
  /**
   * Входит техником A и открывает "ADD NEW CARD"; после теста закрывает окно без сохранения.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoAddCardErrorsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(BILLING_INFO_ADD_CARD.testTimeoutMs);
    const addCardPage = new BillingInfoAddCardErrorsPage(page);
    try {
      await addCardPage.openAddCardModal();
      await use(addCardPage);
    } finally {
      await addCardPage.closeAddCardModal();
    }
  },
});
