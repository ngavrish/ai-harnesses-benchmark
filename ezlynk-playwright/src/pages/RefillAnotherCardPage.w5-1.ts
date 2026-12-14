import { test, type Locator } from '@playwright/test';
import { REFILL_ANOTHER_CARD as data } from '../testdata/refillAnotherCard.w5-1.js';
import { RefillPaymentMailsPage } from './RefillPaymentMailsPage.w5-1.js';

type RefillAnotherCardFixtures = Parameters<
  Parameters<typeof import('../testdata/refillAnotherCardFixtures.w5-1.js').test>[2]
>[0];

/**
 * Мастер "Refill balance" техника прогона с активной картой: оплата второй картой
 * ("2. SPECIFY PAYMENT INFO" → "Use another card" → "3. CONFIRM PAYMENT" → "Confirm") (AA-901032-001).
 * Логин, аккаунт техника, карта прогона и окно "1. ADD TOKENS" — из RefillPaymentMailsPage.
 */
export class RefillAnotherCardPage extends RefillPaymentMailsPage {
  /** Баланс токенов в верхнем меню, записанный перед открытием "Refill balance". */
  balanceBefore?: number;

  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration" техника прогона.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Находит шаг "2. SPECIFY PAYMENT INFO".
   * @returns Локатор шага.
   */
  get paymentStep(): Locator {
    return this.findWizardStep('payment-info-step');
  }

  /**
   * Находит шаг "3. CONFIRM PAYMENT".
   * @returns Локатор шага.
   */
  get confirmationStep(): Locator {
    return this.findWizardStep('confirmation-step');
  }

  /**
   * Находит заголовок видимого шага мастера.
   * @returns Локатор заголовка.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит ссылку "Use another card" шага "2. SPECIFY PAYMENT INFO".
   * @returns Локатор ссылки.
   */
  get useAnotherCardLink(): Locator {
    return this.paymentStep
      .locator('a.use-another-card-link')
      .filter({ hasText: new RegExp(`^\\s*${data.useAnotherCardLink}\\s*$`) });
  }

  /**
   * Находит уведомление о начале обработки платежа.
   * @returns Локатор заголовка уведомления.
   */
  get paymentNotification(): Locator {
    return this.page
      .locator('app-notification-container .notification__title')
      .filter({ hasText: new RegExp(`^\\s*${data.notification}\\s*$`) })
      .first();
  }

  /**
   * Находит поле внутри фрейма платёжного модуля в форме новой карты шага "2. SPECIFY PAYMENT INFO".
   * @param index Номер фрейма: 0 — номер карты, 1 — срок действия, 2 — код безопасности.
   * @param name Атрибут name поля внутри фрейма.
   * @returns Локатор поля.
   */
  findPaymentStripeInput(index: number, name: string): Locator {
    return this.paymentStep
      .frameLocator(`iframe[name^="__privateStripeFrame"] >> nth=${index}`)
      .locator(`input[name="${name}"]`);
  }

  /**
   * Читает количество токенов в верхнем меню.
   * @returns Баланс токенов.
   */
  async readBalance(): Promise<number> {
    await this.waitFor(this.balanceButton);
    return test.step(`Прочитать баланс [локатор=${this.balanceButton}]`, async () => {
      const text = (await this.balanceButton.innerText()).replace(/\D/g, '');
      if (!text) throw new Error('Баланс в верхнем меню не прочитан');
      return Number(text);
    });
  }

  /**
   * Preconditions: записывает баланс до платежа и открывает окно "1. ADD TOKENS".
   */
  override async openAddTokens(): Promise<void> {
    this.balanceBefore = await this.readBalance();
    await super.openAddTokens();
  }

  /**
   * Preconditions: 10 в "Tokens to add" → "Next" → окно "2. SPECIFY PAYMENT INFO".
   */
  async openPaymentInfo(): Promise<void> {
    await this.fill(this.tokensToAddInput, String(data.tokensToAdd));
    await this.click(this.findStepButton(this.wizardStep, 'Next'));
    await this.waitFor(this.paymentStep);
  }

  /**
   * Шаги 1–2: "Use another card" и данные второй тестовой карты.
   */
  async useAnotherCard(): Promise<void> {
    await this.click(this.useAnotherCardLink);
    await this.fill(this.findPaymentStripeInput(0, 'cardnumber'), data.secondCard.number);
    await this.fill(this.findPaymentStripeInput(1, 'exp-date'), data.secondCard.expiry);
    await this.fill(this.findPaymentStripeInput(2, 'cvc'), data.secondCard.cvc);
    await this.fill(this.paymentStep.locator('input[name="holderName"]'), data.secondHolderName);
  }

  /**
   * Шаг 4: отмечает "I agree to the Terms and Conditions" (поведение стенда, решение заказчика 07.12)
   * и нажимает "Confirm".
   */
  async confirmPayment(): Promise<void> {
    const terms = this.confirmationStep.locator('app-check-box label');
    await this.click(terms);
    await this.checkCheckbox(terms.locator('input[type="checkbox"]'));
    await this.click(this.findStepButton(this.confirmationStep, 'Confirm'));
    await test.step(`Дождаться закрытия мастера [ожидание_мс=${data.paymentTimeoutMs}]`, async () => {
      await this.wizardSteps.first().waitFor({ state: 'detached', timeout: data.paymentTimeoutMs });
    });
  }

  /**
   * Ждёт, пока после обработки платежа в верхнем меню появится баланс.
   * @param expected Ожидаемый текст баланса.
   */
  async waitForBalance(expected: string): Promise<void> {
    await test.step(`Дождаться завершения обработки платежа [баланс=${expected}]`, async () => {
      await this.balanceButton
        .filter({ hasText: new RegExp(`^\\s*${expected}\\s*$`) })
        .waitFor({ timeout: data.paymentTimeoutMs });
    });
  }

  /**
   * Сценарий AA-901032-001: оплата 10 токенов второй картой через "Use another card".
   * @param fixtures Открытое окно "2. SPECIFY PAYMENT INFO" и текст ожидаемого результата.
   */
  static async checkAnotherCardPayment({
    refillAnotherCardPage: page,
    expectedResult,
  }: RefillAnotherCardFixtures): Promise<void> {
    if (page.balanceBefore === undefined) throw new Error('Баланс до платежа не записан');
    // Шаги 1–2: "Use another card", данные второй тестовой карты.
    await page.useAnotherCard();
    // Шаг 3: "Next".
    await page.click(page.findStepButton(page.paymentStep, 'Next'));
    // 3.1: открыто окно "3. CONFIRM PAYMENT".
    await page.checkText(
      page.wizardTitle,
      data.confirmPaymentTitle,
      data.expected.confirmPaymentOpened,
    );
    // Шаг 4: "Confirm".
    await page.confirmPayment();
    // 4.1: окно мастера закрыто.
    await page.checkElementCount(page.wizardSteps, 0, data.expected.wizardClosed);
    // 4.2: уведомление "Your payment is being processed".
    await page.checkVisibility(page.paymentNotification, data.expected.notificationShown);
    // 4.3: баланс в верхнем меню = записанный баланс + 10.
    const expectedBalance = (page.balanceBefore + data.tokensToAdd).toLocaleString('en-US');
    await page.waitForBalance(expectedBalance);
    await page.checkText(
      page.balanceButton,
      new RegExp(`^\\s*${expectedBalance}\\s*$`),
      expectedResult,
    );
  }
}
