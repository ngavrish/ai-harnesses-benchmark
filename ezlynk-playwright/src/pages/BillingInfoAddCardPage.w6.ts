import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_ADD_CARD as data } from '../testdata/billingInfoAddCard.w6.js';
import { BillingInfoNoCardPage } from './BillingInfoNoCardPage.w6.js';

type BillingInfoAddCardFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoAddCardFixtures.js').test>[2]
>[0];

/**
 * Окна "CONFIRMATION" и "ADD NEW CARD" страницы "Billing Info" техника.
 * Вход, ожидание "Customers" и переход в "Billing Info" наследуются от BillingInfoNoCardPage.
 */
export class BillingInfoAddCardPage extends BillingInfoNoCardPage {
  /**
   * Находит окно подтверждения паролем "CONFIRMATION".
   * @returns Локатор окна.
   */
  get confirmationModal(): Locator {
    return this.page.locator('app-password-confirmation-modal app-modal-responsive');
  }

  /**
   * Находит поле пароля окна "CONFIRMATION".
   * @returns Локатор поля.
   */
  get confirmationPasswordInput(): Locator {
    return this.confirmationModal.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Confirm" окна "CONFIRMATION".
   * @returns Локатор кнопки.
   */
  get confirmButton(): Locator {
    return this.confirmationModal.locator('app-button').filter({
      hasText: new RegExp(`^\\s*${data.confirmButton}\\s*$`),
    });
  }

  /**
   * Находит окно "ADD NEW CARD".
   * @returns Локатор окна.
   */
  get addCardModal(): Locator {
    return this.page.locator('app-add-new-payment-card-modal app-modal-responsive');
  }

  /**
   * Находит заголовок окна "ADD NEW CARD".
   * @returns Локатор заголовка.
   */
  get addCardModalTitle(): Locator {
    return this.addCardModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку закрытия окна "ADD NEW CARD".
   * @returns Локатор кнопки.
   */
  get addCardModalCloseButton(): Locator {
    return this.addCardModal.locator('app-modal-close-button');
  }

  /**
   * Выполняет Preconditions: вход техником A, страница "Billing Info" без карты ("None").
   */
  async prepareBillingInfo(): Promise<void> {
    await this.prepareCase();
    await test.step(`Дождаться загрузки платёжного модуля [объект=${'Stripe'}]`, async () => {
      // Без него "Add new card" показывает "Operation cannot be completed" вместо подтверждения.
      await this.page.waitForFunction(() => 'Stripe' in window, undefined, {
        timeout: data.modalTimeoutMs,
      });
    });
    await this.openBillingInfo();
    await this.waitFor(this.cardMessage.filter({ hasText: /^\s*None\s*$/ }));
  }

  /**
   * Шаги 1–3: "Add new card" → пароль в окне "CONFIRMATION" → "Confirm".
   */
  async confirmAddNewCard(): Promise<void> {
    await this.click(this.addCardButton);
    await this.fill(this.confirmationPasswordInput, data.testPassword, { sensitive: true });
    await this.click(this.confirmButton);
  }

  /**
   * Cleanup: закрывает окно "ADD NEW CARD" без сохранения, если оно открыто.
   */
  async closeAddCardModal(): Promise<void> {
    if (!(await this.addCardModal.isVisible())) return;
    await this.click(this.addCardModalCloseButton);
    await test.step(`Дождаться закрытия окна [окно=${data.addCardModalTitle}]`, async () => {
      await this.addCardModal.waitFor({ state: 'detached', timeout: data.modalTimeoutMs });
    });
  }

  /**
   * Сценарий AA-901038-001: "Add new card" после подтверждения пароля открывает "ADD NEW CARD".
   * @param fixtures Подготовленная страница "Billing Info" и текст ожидаемого результата.
   */
  static async checkAddCardModalOpened({
    billingInfoAddCardPage: page,
    expectedResult,
  }: BillingInfoAddCardFixtures): Promise<void> {
    // Шаги 1–3: "Add new card" → пароль → "Confirm".
    await page.confirmAddNewCard();
    // 3.1: открывается окно "ADD NEW CARD".
    const title = await page.readVisibleText(page.addCardModalTitle, 'заголовок окна');
    await page.checkEqual(title, data.addCardModalTitle, 'Заголовок окна', expectedResult);
  }
}
