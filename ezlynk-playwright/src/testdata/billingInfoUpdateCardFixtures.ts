import { BillingInfoUpdateCardPage } from '../pages/BillingInfoUpdateCardPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BILLING_INFO_ADD_CARD } from './billingInfoAddCard.js';

/**
 * Фикстура кейса AA-901041-001: Preconditions (вход техником A, "Billing Info", карта для кейса
 * в блоке "Active card") и Cleanup (закрыть "UPDATE CARD" крестиком, удалить карту кейса).
 */
export const test = defineTest.extend<{
  billingInfoUpdateCardPage: BillingInfoUpdateCardPage;
}>({
  /**
   * Входит техником A и привязывает карту для кейса; после теста закрывает окно и удаляет карту.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  billingInfoUpdateCardPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(BILLING_INFO_ADD_CARD.testTimeoutMs);
    const updateCardPage = new BillingInfoUpdateCardPage(page);
    try {
      await updateCardPage.addCaseCard();
      await use(updateCardPage);
    } finally {
      await updateCardPage.removeCaseCard();
    }
  },
});
