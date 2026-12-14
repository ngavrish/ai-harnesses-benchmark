import { BillingInfoAddedCardPage } from '../pages/BillingInfoAddedCardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901040-001: Preconditions (вход техником A без карты, окно "ADD NEW CARD"
 * открыто) и Cleanup (удалить карту, привязанную тестом; иначе закрыть окно без сохранения).
 */
export const test = defineTest.extend<{
  billingInfoAddedCardPage: BillingInfoAddedCardPage;
}>({
  /**
   * Входит техником A и открывает "ADD NEW CARD"; после теста удаляет привязанную карту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoAddedCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(BILLING_INFO_ADD_CARD.testTimeoutMs);
    const addedCardPage = new BillingInfoAddedCardPage(page);
    try {
      await addedCardPage.openAddCardModal();
      await use(addedCardPage);
    } finally {
      await addedCardPage.removeAddedCard();
    }
  },
});
