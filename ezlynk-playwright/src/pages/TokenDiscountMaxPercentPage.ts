import type { Locator } from '@playwright/test';
import { TOKEN_DISCOUNT_MAX_PERCENT as data } from '../testdata/tokenDiscountMaxPercent.js';
import { TOKEN_DISCOUNT_PURCHASE as purchaseData } from '../testdata/tokenDiscountPurchase.js';
import {
  formatDiscount,
  formatRegExpLiteral,
  TokenDiscountPurchasePage,
  type DiscountRecord,
} from './TokenDiscountPurchasePage.js';

type TokenDiscountMaxPercentFixtures = Parameters<
  Parameters<typeof import('../testdata/tokenDiscountMaxPercentFixtures.js').test>[2]
>[0];

/** Скидка кейса: порог токенов и процент. */
type CaseDiscount = typeof data.firstDiscount;

/** Отправленное этим прогоном окно "ADD DISCOUNT": скидка, id до "Add" и найденный id записи. */
type SubmittedDiscount = { discount: CaseDiscount; idsBefore: Set<number>; id?: number };

/**
 * Определяет, что запись скидки совпадает со скидкой кейса.
 * @param record Строка скидки из API.
 * @param discount Скидка кейса.
 * @returns Признак совпадения порога и процента.
 */
function isSameDiscount(record: DiscountRecord, discount: CaseDiscount): boolean {
  return formatDiscount(record) === `${discount.tokenAmount} — ${discount.percentOff}%`;
}

/** "DISCOUNT SYSTEM" администратора: две подходящие скидки и расчёт покупки 9 токенов техником A. */
export class TokenDiscountMaxPercentPage extends TokenDiscountPurchasePage {
  /** Окна "ADD DISCOUNT", отправленные этим прогоном, в порядке шагов. */
  private readonly submitted: SubmittedDiscount[] = [];

  /**
   * Находит строку таблицы "DISCOUNT SYSTEM" по порогу и проценту.
   * @param discount Скидка кейса.
   * @returns Локатор строки с этими "For Purchasing At Once More Than" и "% Off".
   */
  findDiscountRow(discount: CaseDiscount): Locator {
    return this.discountRows
      .filter({
        has: this.page.locator('.token-amount-text', {
          hasText: new RegExp(`^\\s*${discount.tokenAmount}\\s*$`),
        }),
      })
      .filter({
        has: this.page.locator('app-table-body-cell', {
          hasText: new RegExp(`^\\s*${discount.percentOff}%\\s*$`),
        }),
      });
  }

  /**
   * Находит запись скидки, добавленную окном этого прогона: по id, иначе единственную новую
   * (без id до "Add") запись с теми же порогом и процентом.
   * @param records Строки скидок из API.
   * @param item Отправленное окно "ADD DISCOUNT".
   * @returns Запись прогона или undefined, если её нет или она неоднозначна.
   */
  findOwnRecord(records: DiscountRecord[], item: SubmittedDiscount): DiscountRecord | undefined {
    if (item.id !== undefined) return records.find((record) => record.id === item.id);
    const added = records.filter(
      (record) => isSameDiscount(record, item.discount) && !item.idsBefore.has(record.id),
    );
    return added.length === 1 ? added[0] : undefined;
  }

  /**
   * Шаги 1 и 2: "Add discount" → порог и процент → "Add", ждёт сохранения и строки в таблице.
   * @param discount Добавляемая скидка.
   */
  async addCaseDiscount(discount: CaseDiscount): Promise<void> {
    // Клик "Add discount", пока окно предыдущего добавления ещё в DOM, теряется.
    await this.waitFor(this.page.locator('app-change-token-discount'), 'detached');
    const item: SubmittedDiscount = {
      discount,
      idsBefore: new Set((await this.readDiscounts()).map((record) => record.id)),
    };
    await this.click(this.page.getByText(purchaseData.addDiscountButton, { exact: true }));
    const amountInput = this.addDiscountModal.locator('input[name="tokenAmount"]');
    await this.waitFor(amountInput);
    await this.fill(amountInput, String(discount.tokenAmount));
    await this.fill(
      this.addDiscountModal.locator('input[name="percentOff"]'),
      String(discount.percentOff),
    );
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === purchaseData.api.discounts &&
        response.ok(),
    );
    this.discountSubmitted = true;
    this.submitted.push(item);
    await this.click(
      this.addDiscountModal.locator('app-button').filter({ hasText: /^\s*Add\s*$/ }),
    );
    await saved;
    await this.waitFor(amountInput, 'hidden');
    // POST возвращает пустое тело: id своей записи — новый id после "Add".
    item.id = this.findOwnRecord(await this.readDiscounts(), item)?.id;
  }

  /**
   * Проверяет, что строка добавленной скидки есть в таблице и в записях API.
   * @param discount Добавленная скидка кейса.
   * @param expectedResult Текст пункта Expected results для названия шага.
   */
  async checkDiscountAdded(discount: CaseDiscount, expectedResult: string): Promise<void> {
    await this.checkElementCount(this.findDiscountRow(discount), 1, expectedResult);
    const item = this.submitted.find((submitted) => submitted.discount === discount);
    const record = item && this.findOwnRecord(await this.readDiscounts(), item);
    await this.checkEqual(
      record && formatDiscount(record),
      `${discount.tokenAmount} — ${discount.percentOff}%`,
      'Добавленная запись скидки',
      expectedResult,
    );
  }

  /**
   * Шаг 5: вводит 9 в поле "Tokens to add" окна "1. ADD TOKENS".
   */
  override async fillTokensToAdd(): Promise<void> {
    await this.fill(this.wizardStep.locator('input[name="tokensToAdd"]'), String(data.tokensToAdd));
  }

  /**
   * Cleanup: удаляет скидки, добавленные этим прогоном, через меню → "Delete discount" → "Delete".
   */
  override async deleteCaseDiscount(): Promise<void> {
    if (!this.discountSubmitted) return;
    const records = await this.readDiscounts();
    const own = this.submitted.filter((item) => this.findOwnRecord(records, item));
    if (own.length === 0) return;
    // Окно "ADD DISCOUNT", оставшееся после ошибки, перекрывает меню и строки таблицы.
    const amountInput = this.addDiscountModal.locator('input[name="tokenAmount"]');
    if (await amountInput.isVisible()) {
      await this.click(this.addDiscountModal.locator('app-modal-close-button'));
      await this.waitFor(amountInput, 'hidden');
    }
    await this.openDiscountSystem();
    for (const item of own) await this.deleteDiscountRow(this.findDiscountRow(item.discount));
  }

  /**
   * Cleanup: проверяет, что скидок прогона нет, а остальные строки совпадают со снимком до шага 1.
   */
  override async checkDiscountsRestored(): Promise<void> {
    if (!this.baselineDiscounts || !this.discountSubmitted) return;
    const records = await this.readDiscounts();
    await this.checkEqual(
      this.submitted.some((item) => this.findOwnRecord(records, item)),
      false,
      'Скидки кейса в "DISCOUNT SYSTEM"',
    );
    await this.checkDeepEqual(
      records.map(formatDiscount).sort(),
      this.baselineDiscounts,
      'Остальные строки "DISCOUNT SYSTEM"',
    );
  }

  /**
   * Сценарий AA-901351-001: из подходящих скидок 3 — 20% и 6 — 5% к покупке 9 токенов
   * применяется наибольший процент (20%).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMaxPercentApplied({
    tokenDiscountMaxPercentPage: page,
    expectedResult,
  }: TokenDiscountMaxPercentFixtures): Promise<void> {
    // Шаг 1: "Add discount" → 3 и 20% → "Add".
    await page.addCaseDiscount(data.firstDiscount);
    // 1.1: строка 3 — 20%.
    await page.checkDiscountAdded(data.firstDiscount, data.expected.firstDiscountRow);
    // Шаг 2: "Add discount" → 6 и 5% → "Add".
    await page.addCaseDiscount(data.secondDiscount);
    // 2.1: строка 6 — 5%.
    await page.checkDiscountAdded(data.secondDiscount, data.expected.secondDiscountRow);
    // Шаги 3–5: техник A открывает "Refill balance", подтверждает пароль и вводит 9 токенов.
    await page.openAddTokens();
    await page.fillTokensToAdd();
    // 5.1: Subtotal $180.00, Discount $36.00 = 20% (значение Discount содержит ещё "Learn more").
    await page.checkText(
      page.findPairValue('Subtotal'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.subtotal)}\\s*$`),
      data.expected.maxPercentApplied,
    );
    await page.checkText(
      page.findPairValue('Discount'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountAmount)}(?:\\s|$)`),
      expectedResult,
    );
  }
}
