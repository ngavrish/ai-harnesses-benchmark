import { expect, test, type Browser, type Locator } from '@playwright/test';
import { TOKEN_DISCOUNT_EDIT as data } from '../testdata/tokenDiscountEdit.js';
import { TOKEN_DISCOUNT_PURCHASE as purchaseData } from '../testdata/tokenDiscountPurchase.js';
import {
  formatDiscount,
  formatRegExpLiteral,
  TokenDiscountPurchasePage,
  type DiscountRecord,
} from './TokenDiscountPurchasePage.js';

type TokenDiscountEditFixtures = Parameters<
  Parameters<typeof import('../testdata/tokenDiscountEditFixtures.js').test>[2]
>[0];

/**
 * Определяет добавленную в Preconditions строку скидки 7 — 12%.
 * @param record Строка скидки из API.
 * @returns Признак строки 7 — 12%.
 */
function isAddedDiscount(record: DiscountRecord): boolean {
  const { tokenAmount, percentOff } = purchaseData.discount;
  return formatDiscount(record) === `${tokenAmount} — ${percentOff}%`;
}

/** "DISCOUNT SYSTEM" администратора: изменение скидки 7 — 12% на 4 — 18% и расчёт покупки техником A. */
export class TokenDiscountEditPage extends TokenDiscountPurchasePage {
  /** Идентификатор записи скидки, добавленной этим прогоном в Preconditions. */
  private caseDiscountId?: number;

  /** Количество строк таблицы скидок после добавления 7 — 12% (до изменения). */
  private discountCountBeforeEdit = 0;

  /** Идентификаторы скидок перед "Add" в Preconditions: новая запись 7 — 12% — своя. */
  private idsBeforeAdd?: Set<number>;

  /**
   * Находит строку таблицы "DISCOUNT SYSTEM" по порогу "For Purchasing At Once More Than".
   * @param tokenAmount Порог токенов строки.
   * @returns Локатор строки с этим порогом.
   */
  findDiscountRow(tokenAmount: number): Locator {
    return this.discountRows.filter({
      has: this.page.locator('.token-amount-text', {
        hasText: new RegExp(`^\\s*${tokenAmount}\\s*$`),
      }),
    });
  }

  /**
   * Находит строку таблицы по порогу и проценту записи скидки.
   * @param record Запись скидки из API.
   * @returns Локатор строки с этими порогом и "% Off".
   */
  findRecordRow(record: DiscountRecord): Locator {
    const percent = Math.round(Number(record.percentOff) * 100);
    return this.findDiscountRow(record.tokenAmount).filter({
      has: this.page.locator('app-table-body-cell', {
        hasText: new RegExp(`^\\s*${percent}%\\s*$`),
      }),
    });
  }

  /**
   * Находит строку изменённой скидки (порог 4).
   * @returns Локатор строки с порогом 4.
   */
  get editedDiscountRow(): Locator {
    return this.findDiscountRow(data.editedDiscount.tokenAmount);
  }

  /**
   * Находит окно "EDIT DISCOUNT".
   * @returns Локатор окна изменения скидки.
   */
  get editDiscountModal(): Locator {
    return this.addDiscountModal.filter({ hasText: data.editDiscountTitle });
  }

  /**
   * Выполняет Preconditions: базовую подготовку (вход администратора, нет строк 0–9, техник A
   * на "Customers"), затем добавляет скидку 7 — 12% и запоминает её запись.
   * @param browser Браузер теста для второй сессии.
   */
  override async prepareCase(browser: Browser): Promise<void> {
    await super.prepareCase(browser);
    // Своя запись — новый id 7 — 12% после "Add": так чужая строка параллельного прогона не путается со своей.
    this.idsBeforeAdd = new Set((await this.readDiscounts()).map((record) => record.id));
    await this.addDiscount();
    const records = await this.readDiscounts();
    const own = this.findOwnDiscount(records);
    if (!own) throw new Error('Своя строка 7 — 12% после "Add" не найдена');
    this.caseDiscountId = own.id;
    const caseRows = records.filter(isAddedDiscount).length;
    if (caseRows !== 1) {
      throw new Error(`Кроме своей есть чужие строки 7 — 12%: всего ${caseRows}`);
    }
    this.discountCountBeforeEdit = records.length;
    await test.step(`Дождаться строк скидок [количество=${records.length}]`, async () => {
      await expect(this.discountRows).toHaveCount(records.length, {
        timeout: purchaseData.loginTimeoutMs,
      });
    });
    await this.waitFor(this.caseDiscountRow);
  }

  /**
   * Шаги 1–3: меню строки 7 — 12% → "Edit discount" → 4 и 18% → "Save", ждёт PUT этой записи.
   */
  async updateCaseDiscount(): Promise<void> {
    const row = this.caseDiscountRow;
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.editDiscountItem }),
    );
    const amountInput = this.editDiscountModal.locator('input[name="tokenAmount"]');
    await this.waitFor(amountInput);
    // Поля заполняются значениями записи: ждём их, чтобы предзаполнение не перезаписало ввод.
    const percentInput = this.editDiscountModal.locator('input[name="percentOff"]');
    const savedAmount = String(purchaseData.discount.tokenAmount);
    const savedPercent = String(purchaseData.discount.percentOff);
    await test.step(`Дождаться значений скидки в окне [порог=${savedAmount}, процент=${savedPercent}]`, async () => {
      await expect(amountInput).toHaveValue(savedAmount);
      await expect(percentInput).toHaveValue(savedPercent);
    });
    await this.fill(amountInput, String(data.editedDiscount.tokenAmount));
    await this.fill(percentInput, String(data.editedDiscount.percentOff));
    const savedPath = `${purchaseData.api.discounts}/${this.caseDiscountId}`;
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === savedPath &&
        response.ok(),
    );
    await this.click(
      this.editDiscountModal
        .locator('app-button')
        .filter({ hasText: new RegExp(`^\\s*${data.saveButton}\\s*$`) }),
    );
    await saved;
    await this.waitFor(amountInput, 'hidden');
  }

  /**
   * Шаг 6: вводит 9 в поле "Tokens to add" окна "1. ADD TOKENS".
   */
  override async fillTokensToAdd(): Promise<void> {
    await this.fill(this.wizardStep.locator('input[name="tokensToAdd"]'), String(data.tokensToAdd));
  }

  /**
   * Проверяет через API, что запись кейса сохранила идентификатор и получила 4 — 18%,
   * а количество скидок не изменилось.
   * @param expectedResult Текст пункта Expected results для названия шага.
   */
  async checkEditedRecord(expectedResult: string): Promise<void> {
    const records = await this.readDiscounts();
    const record = records.find((item) => item.id === this.caseDiscountId);
    const { tokenAmount, percentOff } = data.editedDiscount;
    await this.checkEqual(
      record && formatDiscount(record),
      `${tokenAmount} — ${percentOff}%`,
      `Скидка с id=${this.caseDiscountId}`,
      expectedResult,
    );
    await this.checkEqual(
      records.length,
      this.discountCountBeforeEdit,
      'Количество скидок',
      expectedResult,
    );
  }

  /**
   * Находит запись скидки этого прогона: по запомненному id, иначе единственную новую
   * (отсутствовавшую перед "Add") строку 7 — 12%. Чужие строки, бывшие до "Add", не берёт.
   * @param records Строки скидок из API.
   * @returns Запись кейса или undefined, если её нет или она неоднозначна.
   */
  findOwnDiscount(records: DiscountRecord[]): DiscountRecord | undefined {
    if (this.caseDiscountId !== undefined) {
      return records.find((record) => record.id === this.caseDiscountId);
    }
    const idsBefore = this.idsBeforeAdd;
    if (!idsBefore) return undefined;
    const added = records.filter((record) => isAddedDiscount(record) && !idsBefore.has(record.id));
    return added.length === 1 ? added[0] : undefined;
  }

  /**
   * Cleanup: удаляет скидку кейса (4 — 18% или 7 — 12%, если изменение не сохранилось),
   * только если её добавил этот прогон.
   */
  override async deleteCaseDiscount(): Promise<void> {
    if (!this.discountSubmitted) return;
    const record = this.findOwnDiscount(await this.readDiscounts());
    if (!record) return;
    // Окно "EDIT DISCOUNT", оставшееся после ошибки, перекрывает меню и строки таблицы.
    const editAmount = this.editDiscountModal.locator('input[name="tokenAmount"]');
    if (await editAmount.isVisible()) {
      await this.click(this.editDiscountModal.locator('app-modal-close-button'));
      await this.waitFor(editAmount, 'hidden');
    }
    await this.openDiscountSystem();
    await this.deleteDiscountRow(this.findRecordRow(record));
  }

  /**
   * Cleanup: проверяет, что записи кейса нет, а остальные строки совпадают со снимком до шага 1.
   */
  override async checkDiscountsRestored(): Promise<void> {
    if (!this.baselineDiscounts || !this.discountSubmitted) return;
    const records = await this.readDiscounts();
    await this.checkEqual(
      this.findOwnDiscount(records) === undefined,
      true,
      'Скидка кейса удалена из "DISCOUNT SYSTEM"',
    );
    await this.checkDeepEqual(
      records.map(formatDiscount).sort(),
      this.baselineDiscounts,
      'Остальные строки "DISCOUNT SYSTEM"',
    );
  }

  /**
   * Сценарий AA-901349-001: скидка 7 — 12% изменяется на 4 — 18%, и покупка 9 токенов
   * техником A рассчитывается с новыми параметрами.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDiscountEdited({
    tokenDiscountEditPage: page,
    expectedResult,
  }: TokenDiscountEditFixtures): Promise<void> {
    // Шаги 1–3: меню строки 7 — 12% → "Edit discount" → 4 и 18% → "Save".
    await page.updateCaseDiscount();
    // 3.1: та же запись показывает 4 — 18%, строки 7 нет, новых строк нет.
    const { tokenAmount, percentOff } = data.editedDiscount;
    await page.checkElementCount(page.caseDiscountRow, 0, data.expected.discountEdited);
    await page.checkElementCount(
      page.discountRows,
      page.discountCountBeforeEdit,
      data.expected.discountEdited,
    );
    await page.checkText(
      page.editedDiscountRow.locator('.token-amount-text'),
      new RegExp(`^\\s*${tokenAmount}\\s*$`),
      data.expected.discountEdited,
    );
    await page.checkText(
      page.editedDiscountRow.locator('app-table-body-cell').nth(1),
      new RegExp(`^\\s*${percentOff}%\\s*$`),
      data.expected.discountEdited,
    );
    await page.checkEditedRecord(data.expected.discountEdited);
    // Шаги 4–6: техник A открывает "Refill balance", подтверждает пароль и вводит 9 токенов.
    await page.openAddTokens();
    await page.fillTokensToAdd();
    // 6.1: Subtotal $180.00, Discount $32.40 (значение Discount содержит ещё "Learn more").
    await page.checkText(
      page.findPairValue('Subtotal'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.subtotal)}\\s*$`),
      data.expected.purchaseCalculation,
    );
    await page.checkText(
      page.findPairValue('Discount'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountAmount)}(?:\\s|$)`),
      expectedResult,
    );
  }
}
