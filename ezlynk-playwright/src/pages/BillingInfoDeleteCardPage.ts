import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_ADD_CARD } from '../testdata/billingInfoAddCard.js';
import { BILLING_INFO_ADDED_CARD } from '../testdata/billingInfoAddedCard.js';
import { BILLING_INFO_DELETE_CARD as data } from '../testdata/billingInfoDeleteCard.js';
import { BillingInfoUpdateCardPage } from './BillingInfoUpdateCardPage.js';

type BillingInfoDeleteCardFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoDeleteCardFixtures.js').test>[2]
>[0];

/**
 * Пункт "Delete card" меню карты и окно "DELETE THIS CARD?" страницы "Billing Info".
 * Вход, привязка карты, меню карты, окно удаления и полное удаление карты наследуются
 * от BillingInfoUpdateCardPage / BillingInfoAddedCardPage.
 */
export class BillingInfoDeleteCardPage extends BillingInfoUpdateCardPage {
  /**
   * Находит заголовок окна "DELETE THIS CARD?".
   * @returns Локатор заголовка.
   */
  get deleteCardModalTitle(): Locator {
    return this.deleteCardModal.locator('app-modal-title .title');
  }

  /**
   * Preconditions: вход техником A, "Billing Info", привязка карты для кейса
   * ("Add new card" → пароль → "Confirm" → данные тестовой карты → "Add").
   */
  override async addCaseCard(): Promise<void> {
    await this.openAddCardModal();
    const { card } = BILLING_INFO_ADDED_CARD;
    await this.fill(this.findStripeInput(0, 'cardnumber'), card.number);
    await this.fill(this.findStripeInput(1, 'exp-date'), card.expiry);
    await this.fill(this.findStripeInput(2, 'cvc'), card.cvc);
    await this.fill(this.holderNameInput, data.holderName);
    await this.submitCard();
    await this.waitFor(this.activeCardName);
  }

  /**
   * Шаги 1–3: "Delete card" в меню карты → пароль в окне "CONFIRMATION" → "Confirm".
   */
  async confirmDeleteCard(): Promise<void> {
    await this.click(this.cardMenuButton);
    await this.click(this.deleteCardMenuItem);
    await this.fill(this.confirmationPasswordInput, BILLING_INFO_ADD_CARD.testPassword, {
      sensitive: true,
    });
    await this.click(this.confirmButton);
  }

  /**
   * Cleanup: нажимает "Delete" в открытом окне "DELETE THIS CARD?" и ждёт "None";
   * если окно не открылось, удаляет карту кейса полным сценарием.
   */
  async deleteCaseCard(): Promise<void> {
    if (!(await this.deleteCardModal.isVisible())) {
      await this.removeCaseCard();
      return;
    }
    await this.click(this.deleteCardButton);
    await test.step(`Дождаться удаления карты [окно=${data.deleteCardModalTitle}]`, async () => {
      await this.deleteCardModal.waitFor({
        state: 'detached',
        timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs,
      });
    });
    await this.waitFor(this.cardMessage.filter({ hasText: /^\s*None\s*$/ }));
  }

  /**
   * Сценарий AA-901043-001: "Delete card" после подтверждения пароля открывает
   * "DELETE THIS CARD?".
   * @param fixtures Страница "Billing Info" с картой кейса и текст ожидаемого результата.
   */
  static async checkDeleteCardModalOpened({
    billingInfoDeleteCardPage: page,
    expectedResult,
  }: BillingInfoDeleteCardFixtures): Promise<void> {
    // Шаги 1–3: "Delete card" → пароль → "Confirm".
    await page.confirmDeleteCard();
    // 3.1: открывается окно "DELETE THIS CARD?".
    const title = await page.readVisibleText(page.deleteCardModalTitle, 'заголовок окна');
    await page.checkEqual(title, data.deleteCardModalTitle, 'Заголовок окна', expectedResult);
  }
}
