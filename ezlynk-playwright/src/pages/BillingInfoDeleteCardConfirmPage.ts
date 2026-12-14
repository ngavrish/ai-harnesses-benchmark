import { test } from '@playwright/test';
import { BILLING_INFO_ADD_CARD } from '../testdata/billingInfoAddCard.js';
import { BILLING_INFO_ADDED_CARD } from '../testdata/billingInfoAddedCard.js';
import { BILLING_INFO_DELETE_CARD_CONFIRM as data } from '../testdata/billingInfoDeleteCardConfirm.js';
import { BillingInfoDeleteCardPage } from './BillingInfoDeleteCardPage.js';

type BillingInfoDeleteCardConfirmFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoDeleteCardConfirmFixtures.js').test>[2]
>[0];

/**
 * Кнопка "Delete" окна "DELETE THIS CARD?" и блок "Active card" после удаления карты.
 * Вход, привязка карты, "Delete card" → пароль → "Confirm" и удаление карты в Cleanup
 * наследуются от BillingInfoDeleteCardPage.
 */
export class BillingInfoDeleteCardConfirmPage extends BillingInfoDeleteCardPage {
  /**
   * Привязывает карту для кейса с собственным именем владельца (метка прогона).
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
   * Preconditions: вход техником A, "Billing Info", карта для кейса, "Delete card" → пароль →
   * "Confirm"; стартовая страница — окно "DELETE THIS CARD?".
   */
  async openDeleteCardModal(): Promise<void> {
    await this.addCaseCard();
    await this.confirmDeleteCard();
    await this.waitFor(this.deleteCardButton);
  }

  /**
   * Шаг 1: нажимает "Delete" и ждёт закрытия окна "DELETE THIS CARD?".
   */
  async deleteCard(): Promise<void> {
    await this.click(this.deleteCardButton);
    await test.step(`Дождаться закрытия окна [окно=${data.deleteCardModalTitle}]`, async () => {
      await this.deleteCardModal.waitFor({
        state: 'detached',
        timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs,
      });
    });
  }

  /**
   * Сценарий AA-901044-001: после "Delete" в блоке "Active card" указано "None"
   * и есть кнопка "Add new card".
   * @param fixtures Открытое окно "DELETE THIS CARD?" и текст ожидаемого результата.
   */
  static async checkCardDeleted({
    billingInfoDeleteCardConfirmPage: page,
    expectedResult,
  }: BillingInfoDeleteCardConfirmFixtures): Promise<void> {
    // Шаг 1: нажать "Delete".
    await page.deleteCard();
    // 1.1: в "Active card" — "None" и кнопка "Add new card".
    await page.checkText(
      page.cardMessage,
      new RegExp(`^\\s*${data.noCardText}\\s*$`),
      data.expected.cardDeleted,
    );
    await page.checkVisibility(page.addCardButton, expectedResult);
  }
}
