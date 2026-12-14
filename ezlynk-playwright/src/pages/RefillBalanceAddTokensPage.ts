import type { Locator } from '@playwright/test';
import { REFILL_BALANCE_ADD_TOKENS as data } from '../testdata/refillBalanceAddTokens.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type RefillBalanceAddTokensFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceAddTokensFixtures.js').test>[2]
>[0];

/**
 * Экранирует текст для точного совпадения в регулярном выражении.
 * @param text Исходный текст.
 * @returns Текст с экранированными спецсимволами.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Количество токенов в верхнем меню техника, окно "CONFIRMATION" и мастер "Refill balance".
 * Вход техником A и ожидание "Customers" наследуются от SupportedVehiclesPage.
 */
export class RefillBalanceAddTokensPage extends SupportedVehiclesPage {
  /**
   * Находит количество токенов в верхнем меню.
   * @returns Локатор баланса компании.
   */
  get tokenBalance(): Locator {
    return this.page.locator('app-user-profile-tokens [title^="Your company balance"]').first();
  }

  /**
   * Находит пункт "Refill balance" меню баланса.
   * @returns Локатор пункта меню.
   */
  get refillBalanceItem(): Locator {
    return this.page.locator('app-user-profile-tokens .menu li').filter({
      hasText: new RegExp(`^\\s*${data.refillBalanceItem}\\s*$`),
    });
  }

  /**
   * Находит поле пароля окна "CONFIRMATION".
   * @returns Локатор поля пароля.
   */
  get passwordInput(): Locator {
    return this.page.getByPlaceholder(data.passwordPlaceholder);
  }

  /**
   * Находит видимый шаг мастера "Refill balance".
   * @returns Локатор текущего шага мастера.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага мастера.
   * @returns Локатор заголовка окна.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит поле "Tokens to add" окна "1. ADD TOKENS".
   * @returns Локатор поля количества токенов.
   */
  get tokensToAddInput(): Locator {
    return this.wizardStep.locator('input[name="tokensToAdd"]');
  }

  /**
   * Шаги 2–4: выбирает "Refill balance", вводит пароль в "CONFIRMATION" и нажимает "Confirm".
   */
  async confirmRefillBalance(): Promise<void> {
    await this.click(this.refillBalanceItem);
    await this.waitFor(
      this.page.locator('app-modal-title .title:visible', { hasText: data.confirmationTitle }),
    );
    await this.fill(this.passwordInput, data.confirmationPassword, { sensitive: true });
    await this.click(this.page.getByText(data.confirmButton, { exact: true }));
  }

  /**
   * Cleanup: закрывает окно "1. ADD TOKENS" крестиком без покупки, если оно открыто.
   */
  async closeAddTokens(): Promise<void> {
    if (!(await this.tokensToAddInput.isVisible())) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.tokensToAddInput, 'hidden');
  }

  /**
   * Сценарий AA-901025-001: меню баланса содержит "Refill balance", после подтверждения
   * пароля открывается окно "1. ADD TOKENS".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAddTokensOpened({
    refillBalanceAddTokensPage: page,
    expectedResult,
  }: RefillBalanceAddTokensFixtures): Promise<void> {
    // Шаг 1: количество токенов в верхнем меню.
    await page.click(page.tokenBalance);
    // 1.1: меню с опцией "Refill balance".
    await page.checkVisibility(page.refillBalanceItem, data.expected.refillBalanceMenu);
    // Шаги 2–4: "Refill balance" → пароль → "Confirm".
    await page.confirmRefillBalance();
    // 4.1: окно "1. ADD TOKENS".
    await page.checkText(
      page.wizardTitle,
      new RegExp(`^\\s*${formatRegExpLiteral(data.addTokensTitle)}\\s*$`),
      expectedResult,
    );
  }
}
