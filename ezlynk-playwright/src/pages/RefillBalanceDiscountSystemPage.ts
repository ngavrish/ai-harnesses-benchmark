import { test, type Locator } from '@playwright/test';
import {
  REFILL_BALANCE_DISCOUNT_SYSTEM as data,
  RETURN_FROM_DISCOUNT_SYSTEM as returnData,
} from '../testdata/refillBalanceDiscountSystem.js';
import { RefillBalanceAddTokensPage } from './RefillBalanceAddTokensPage.js';

type RefillBalanceDiscountSystemFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceDiscountSystemFixtures.js').test>[2]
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
 * Окно "1. ADD TOKENS" техника и окно "OUR DISCOUNT SYSTEM", которое открывает "Learn more"
 * рядом с "Discount". Вход и открытие мастера наследуются от RefillBalanceAddTokensPage.
 */
export class RefillBalanceDiscountSystemPage extends RefillBalanceAddTokensPage {
  /**
   * Находит ссылку "Learn more" в поле "Discount" видимого шага мастера.
   * Текст ссылки содержит ещё и скрытую подсказку, поэтому совпадение — по началу текста.
   * @returns Локатор ссылки.
   */
  get learnMoreLink(): Locator {
    return this.wizardStep.locator('a.discount-learn-more').filter({
      hasText: new RegExp(`^\\s*${formatRegExpLiteral(data.learnMoreText)}`),
    });
  }

  /**
   * Находит окно "OUR DISCOUNT SYSTEM". Сам хост имеет размер 0×0 и всегда «скрыт»,
   * поэтому ждать нужно внутренние элементы.
   * @returns Локатор хоста окна.
   */
  get discountSystemModal(): Locator {
    return this.page.locator('app-token-discounts-modal');
  }

  /**
   * Находит заголовок окна "OUR DISCOUNT SYSTEM".
   * @returns Локатор заголовка.
   */
  get discountSystemTitle(): Locator {
    return this.discountSystemModal.locator('app-modal-title .title');
  }

  /**
   * Находит плитки скидок окна "OUR DISCOUNT SYSTEM".
   * @returns Локатор плиток "for purchasing N+ -X%".
   */
  get discountTiers(): Locator {
    return this.discountSystemModal.locator('.profile-item');
  }

  /**
   * Находит кнопку "Got it!" окна "OUR DISCOUNT SYSTEM".
   * @returns Локатор кнопки.
   */
  get gotItButton(): Locator {
    return this.discountSystemModal.locator('app-button').filter({
      hasText: new RegExp(`^\\s*${formatRegExpLiteral(data.gotItButton)}\\s*$`),
    });
  }

  /**
   * Находит крестик окна "OUR DISCOUNT SYSTEM" (у каждого шага мастера свой крестик, поэтому
   * поиск ограничен окном скидок).
   * @returns Локатор крестика.
   */
  get discountSystemCloseButton(): Locator {
    return this.discountSystemModal.locator('app-modal-close-button');
  }

  /**
   * Нажимает "Learn more" рядом с "Discount" и ждёт заголовок окна "OUR DISCOUNT SYSTEM".
   */
  async openDiscountSystem(): Promise<void> {
    await this.click(this.learnMoreLink);
    await this.waitFor(this.discountSystemTitle);
  }

  /**
   * Проверяет, что снова показано окно "1. ADD TOKENS": пока открыто "OUR DISCOUNT SYSTEM",
   * его заголовок остаётся в DOM, но скрыт, поэтому сначала проверяется видимость, затем текст.
   * @param expected Текст пункта Expected results для названия шага проверки.
   */
  async checkAddTokensShown(expected: string): Promise<void> {
    await this.checkVisibility(this.wizardTitle, expected);
    await this.checkText(
      this.wizardTitle,
      new RegExp(`^\\s*${formatRegExpLiteral(returnData.addTokensTitle)}\\s*$`),
      expected,
    );
  }

  /**
   * Preconditions: количество токенов → "Refill balance" → пароль → "Confirm", окно "1. ADD TOKENS".
   */
  async openAddTokens(): Promise<void> {
    await this.click(this.tokenBalance);
    await this.confirmRefillBalance();
    await this.waitFor(this.tokensToAddInput);
    await this.waitFor(this.learnMoreLink);
  }

  /**
   * Cleanup: закрывает окно "OUR DISCOUNT SYSTEM" кнопкой "Got it!", если оно открыто.
   */
  async closeDiscountSystem(): Promise<void> {
    if (!(await this.gotItButton.isVisible())) return;
    await this.click(this.gotItButton);
    await this.waitFor(this.discountSystemTitle, 'hidden');
  }

  /**
   * Читает тексты плиток скидок окна "OUR DISCOUNT SYSTEM".
   * @returns Тексты плиток через пробел, по одной строке на плитку.
   */
  async readDiscountTiers(): Promise<string[]> {
    await this.waitFor(this.discountTiers.first());
    return test.step(`Прочитать плитки скидок [окно=${data.discountSystemTitle}]`, async () =>
      (await this.discountTiers.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim()));
  }

  /**
   * Сценарий AA-901026-001: "Learn more" рядом с "Discount" открывает окно
   * "OUR DISCOUNT SYSTEM" со скидками.
   * @param fixtures Страница с открытым окном "1. ADD TOKENS" и текст ожидаемого результата.
   */
  static async checkDiscountSystemOpened({
    refillBalanceDiscountSystemPage: page,
    expectedResult,
  }: RefillBalanceDiscountSystemFixtures): Promise<void> {
    // Шаг 1: "Learn more" рядом с "Discount".
    await page.click(page.learnMoreLink);
    // 1.1: окно "OUR DISCOUNT SYSTEM" открыто.
    await page.checkVisibility(page.discountSystemTitle, data.expected.discountSystemWindow);
    await page.checkText(
      page.discountSystemTitle,
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountSystemTitle)}\\s*$`),
      data.expected.discountSystemWindow,
    );
    // 1.1: в окне перечислены скидки "for purchasing N+ -X%".
    const tiers = await page.readDiscountTiers();
    for (const tier of tiers)
      await page.checkPattern(
        tier,
        data.discountTierPattern,
        `Плитка скидки [текст=${tier}]`,
        data.expected.discountSystemWindow,
      );
    await page.checkMinimum(tiers.length, 1, 'Количество скидок в окне', expectedResult);
  }

  /**
   * Сценарий AA-901027-001: крестик или "Got it!" в окне "OUR DISCOUNT SYSTEM" возвращают
   * в окно "1. ADD TOKENS".
   * @param fixtures Страница с открытым окном "1. ADD TOKENS" и текст ожидаемого результата.
   */
  static async checkDiscountSystemReturn({
    refillBalanceDiscountSystemPage: page,
    expectedResult,
  }: RefillBalanceDiscountSystemFixtures): Promise<void> {
    // Preconditions: окно "OUR DISCOUNT SYSTEM" открыто по "Learn more".
    await page.openDiscountSystem();
    // Шаг 1: крестик в окне "OUR DISCOUNT SYSTEM".
    await page.click(page.discountSystemCloseButton);
    // 1.1: открывается окно "1. ADD TOKENS".
    await page.checkAddTokensShown(returnData.expected.returnByCross);
    // Шаг 2: снова "Learn more".
    await page.openDiscountSystem();
    // Шаг 3: "Got it!".
    await page.click(page.gotItButton);
    // 3.1: открывается окно "1. ADD TOKENS".
    await page.checkVisibility(page.wizardTitle, returnData.expected.returnByGotIt);
    await page.checkText(
      page.wizardTitle,
      new RegExp(`^\\s*${formatRegExpLiteral(returnData.addTokensTitle)}\\s*$`),
      expectedResult,
    );
  }
}
