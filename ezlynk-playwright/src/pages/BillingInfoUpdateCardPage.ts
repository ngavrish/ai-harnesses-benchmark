import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_ADD_CARD } from '../testdata/billingInfoAddCard.js';
import { BILLING_INFO_ADDED_CARD } from '../testdata/billingInfoAddedCard.js';
import { BILLING_INFO_UPDATE_CARD as data } from '../testdata/billingInfoUpdateCard.js';
import { BillingInfoAddedCardPage } from './BillingInfoAddedCardPage.js';

type BillingInfoUpdateCardFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoUpdateCardFixtures.js').test>[2]
>[0];

/**
 * Пункт "Update card" меню карты и окно "UPDATE CARD" страницы "Billing Info".
 * Вход, привязка карты, меню карты и её удаление наследуются от BillingInfoAddedCardPage.
 */
export class BillingInfoUpdateCardPage extends BillingInfoAddedCardPage {
  /**
   * Находит пункт "Update card" меню карты.
   * @returns Локатор пункта.
   */
  get updateCardMenuItem(): Locator {
    return this.cardMenuItems.filter({
      hasText: new RegExp(`^\\s*${data.updateMenuItem}\\s*$`),
    });
  }

  /**
   * Находит окно "UPDATE CARD".
   * @returns Локатор окна.
   */
  get updateCardModal(): Locator {
    return this.page.locator('app-update-payment-card-modal app-modal-responsive');
  }

  /**
   * Находит заголовок окна "UPDATE CARD".
   * @returns Локатор заголовка.
   */
  get updateCardModalTitle(): Locator {
    return this.updateCardModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку закрытия (крестик) окна "UPDATE CARD".
   * @returns Локатор кнопки.
   */
  get updateCardModalCloseButton(): Locator {
    return this.updateCardModal.locator('app-modal-close-button');
  }

  /**
   * Preconditions: вход техником A, "Billing Info", привязка карты для кейса
   * ("Add new card" → пароль → "Confirm" → данные тестовой карты → "Add").
   */
  async addCaseCard(): Promise<void> {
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
   * Шаги 1–3: "Update card" в меню карты → пароль в окне "CONFIRMATION" → "Confirm".
   */
  async confirmUpdateCard(): Promise<void> {
    await this.click(this.cardMenuButton);
    await this.click(this.updateCardMenuItem);
    await this.fill(this.confirmationPasswordInput, BILLING_INFO_ADD_CARD.testPassword, {
      sensitive: true,
    });
    await this.click(this.confirmButton);
  }

  /**
   * Cleanup: закрывает окно "UPDATE CARD" крестиком без сохранения, затем удаляет карту кейса.
   */
  async removeCaseCard(): Promise<void> {
    if (await this.updateCardModal.isVisible()) {
      await this.click(this.updateCardModalCloseButton);
      await test.step(`Дождаться закрытия окна [окно=${data.updateCardModalTitle}]`, async () => {
        await this.updateCardModal.waitFor({
          state: 'detached',
          timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs,
        });
      });
    }
    await this.removeAddedCard();
  }

  /**
   * Сценарий AA-901041-001: "Update card" после подтверждения пароля открывает "UPDATE CARD".
   * @param fixtures Страница "Billing Info" с картой кейса и текст ожидаемого результата.
   */
  static async checkUpdateCardModalOpened({
    billingInfoUpdateCardPage: page,
    expectedResult,
  }: BillingInfoUpdateCardFixtures): Promise<void> {
    // Шаги 1–3: "Update card" → пароль → "Confirm".
    await page.confirmUpdateCard();
    // 3.1: открывается окно "UPDATE CARD".
    const title = await page.readVisibleText(page.updateCardModalTitle, 'заголовок окна');
    await page.checkEqual(title, data.updateCardModalTitle, 'Заголовок окна', expectedResult);
  }
}
