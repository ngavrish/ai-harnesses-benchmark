import { test, type Locator } from '@playwright/test';
import { REFILL_BALANCE_NEXT_PAYMENT as data } from '../testdata/refillBalanceNextPayment.js';
import { RefillBalanceAddTokensPage } from './RefillBalanceAddTokensPage.js';
import { formatRegExpLiteral } from './TokenDiscountPurchasePage.js';

type RefillBalanceNextPaymentFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceNextPaymentFixtures.js').test>[2]
>[0];

/**
 * Мастер "Refill balance" техника A: переход из "1. ADD TOKENS" в "2. SPECIFY PAYMENT INFO".
 * Вход, меню баланса и окно "CONFIRMATION" наследуются от RefillBalanceAddTokensPage.
 */
export class RefillBalanceNextPaymentPage extends RefillBalanceAddTokensPage {
  /**
   * Находит кнопку "Next" видимого шага мастера.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.wizardStep.locator('app-button').filter({
      hasText: new RegExp(`^\\s*${data.nextButton}\\s*$`),
    });
  }

  /**
   * Preconditions: открывает "1. ADD TOKENS" через меню баланса и "CONFIRMATION" и вводит
   * количество токенов из данных кейса в "Tokens to add".
   */
  async openAddTokensWithTokens(): Promise<void> {
    await this.click(this.tokenBalance);
    await this.confirmRefillBalance();
    await test.step(`Дождаться окна "1. ADD TOKENS" [поле=${'tokensToAdd'}]`, async () => {
      await this.tokensToAddInput.waitFor({ timeout: data.addTokensTimeoutMs });
    });
    await this.fill(this.tokensToAddInput, String(data.tokensToAdd));
  }

  /**
   * Шаг 1: нажимает "Next" в окне "1. ADD TOKENS".
   */
  async clickNext(): Promise<void> {
    await this.click(this.nextButton);
  }

  /**
   * Cleanup: закрывает видимый шаг мастера крестиком без оплаты, если мастер открыт.
   */
  async closeWizard(): Promise<void> {
    if (!(await this.wizardStep.first().isVisible())) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.wizardStep, 'hidden');
  }

  /**
   * Сценарий AA-901030-001: "Next" при 10 токенах открывает окно "2. SPECIFY PAYMENT INFO".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPaymentInfoOpened({
    refillBalanceNextPaymentPage: page,
    expectedResult,
  }: RefillBalanceNextPaymentFixtures): Promise<void> {
    // Шаг 1: "Next".
    await page.clickNext();
    // 1.1: окно "2. SPECIFY PAYMENT INFO".
    await page.checkText(
      page.wizardTitle,
      new RegExp(`^\\s*${formatRegExpLiteral(data.paymentInfoTitle)}\\s*$`),
      expectedResult,
    );
  }
}
