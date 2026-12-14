import { expect, test, type Browser, type Locator } from '@playwright/test';
import { REFILL_BALANCE_DISCOUNT_HINT as data } from '../testdata/refillBalanceDiscountHint.js';
import { TOKEN_DISCOUNT_PURCHASE as purchaseData } from '../testdata/tokenDiscountPurchase.js';
import {
  formatDiscount,
  formatRegExpLiteral,
  TokenDiscountPurchasePage,
  type DiscountRecord,
} from './TokenDiscountPurchasePage.js';

type RefillBalanceDiscountHintFixtures = Parameters<
  Parameters<typeof import('../testdata/refillBalanceDiscountHintFixtures.js').test>[2]
>[0];

/**
 * Переводит процент записи скидки из доли ("0.25") в целые проценты.
 * @param record Строка скидки из API.
 * @returns Процент скидки целым числом.
 */
function getPercent(record: DiscountRecord): number {
  return Math.round(Number(record.percentOff) * 100);
}

/**
 * Проверяет наличие строки скидки с заданными порогом и процентом.
 * @param records Строки скидок из API.
 * @param tokenAmount Порог "For Purchasing At Once More Than".
 * @param percent Значение "% Off" целым числом.
 * @returns Признак наличия строки.
 */
function hasDiscount(records: DiscountRecord[], tokenAmount: number, percent: number): boolean {
  return records.some(
    (record) => record.tokenAmount === tokenAmount && getPercent(record) === percent,
  );
}

/**
 * Отбирает строки скидок кейса (пороги 10 и 50) в виде "порог — процент".
 * @param rows Строки скидок в виде "порог — процент".
 * @returns Отсортированные строки порогов кейса.
 */
function filterCaseRows(rows: string[]): string[] {
  const thresholds = [data.lowerDiscount.tokenAmount, data.threshold.tokenAmount];
  return rows.filter((row) => thresholds.some((amount) => row.startsWith(`${amount} — `))).sort();
}

/**
 * Строит регулярное выражение полного текста подсказки, допускающее лишние пробелы вокруг значка.
 * @param hint Текст подсказки из кейса.
 * @returns Регулярное выражение полного текста.
 */
export function formatHintPattern(hint: string): RegExp {
  return new RegExp(`^\\s*${hint.split(' ').map(formatRegExpLiteral).join('\\s+')}\\s*$`);
}

/**
 * Окно "1. ADD TOKENS" техника A при пороге скидки 5% на 50 токенах. Данные кейса готовит
 * администратор в общей таблице "DISCOUNT SYSTEM"; Cleanup возвращает исходные строки.
 */
export class RefillBalanceDiscountHintPage extends TokenDiscountPurchasePage {
  /** Идентификатор строки 50 — 25%, которую этот прогон начал менять на 50 — 5%. */
  private editedThresholdId?: number;

  /** Признак, что этот прогон начал удалять строку 10 — 10%. */
  private lowerDiscountDeleted = false;

  /**
   * Находит строку таблицы "DISCOUNT SYSTEM" по порогу и проценту.
   * @param tokenAmount Порог "For Purchasing At Once More Than".
   * @param percent Значение "% Off" целым числом.
   * @returns Локатор строки.
   */
  findDiscountRow(tokenAmount: number, percent: number): Locator {
    return this.discountRows
      .filter({
        has: this.page.locator('.token-amount-text', {
          hasText: new RegExp(`^\\s*${tokenAmount}\\s*$`),
        }),
      })
      .filter({
        has: this.page.locator('app-table-body-cell', {
          hasText: new RegExp(`^\\s*${percent}%\\s*$`),
        }),
      });
  }

  /**
   * Находит окно "EDIT DISCOUNT".
   * @returns Локатор окна изменения скидки.
   */
  get editDiscountModal(): Locator {
    return this.addDiscountModal.filter({ hasText: data.editDiscountTitle });
  }

  /**
   * Находит подсказку о скидке в окне "1. ADD TOKENS".
   * @returns Локатор подсказки "Add N more token(s) to get X% discount".
   */
  get discountHint(): Locator {
    return this.wizardStep.locator('.next-discount-info-badge');
  }

  /**
   * Проверяет, что в таблице есть исходные строки 10 — 10% и 50 — 25%.
   * @param records Строки скидок из API.
   * @returns Признак исходного состояния строк кейса.
   */
  hasOriginalDiscounts(records: DiscountRecord[]): boolean {
    const { threshold, lowerDiscount } = data;
    return (
      hasDiscount(records, lowerDiscount.tokenAmount, lowerDiscount.percentOff) &&
      hasDiscount(records, threshold.tokenAmount, threshold.originalPercent)
    );
  }

  /**
   * Preconditions: вход администратора, ожидание исходных строк 10 — 10% и 50 — 25%, снимок таблицы,
   * подготовка данных кейса (50 — 5%, без 10 — 10%), вход техника A и окно "1. ADD TOKENS".
   * @param browser Браузер теста для второй сессии.
   */
  override async prepareCase(browser: Browser): Promise<void> {
    await super.prepareCase(browser);
    // Строки 10 и 50 мог временно изменить параллельный прогон этого кейса: ждём их возврата.
    await test.step(`Дождаться исходных строк скидок [нижний_порог=${data.lowerDiscount.tokenAmount}, порог=${data.threshold.tokenAmount}]`, () =>
      expect
        .poll(async () => this.hasOriginalDiscounts(await this.readDiscounts()), {
          timeout: data.baselineWaitMs,
          intervals: [5000],
        })
        .toBe(true));
    this.baselineDiscounts = (await this.readDiscounts()).map(formatDiscount).sort();
    await this.openDiscountSystem();
    await this.updateThresholdPercent(data.threshold.originalPercent, data.threshold.casePercent);
    await this.deleteLowerDiscount();
    await this.openAddTokens();
  }

  /**
   * Меняет процент строки порога 50 через меню строки → "Edit discount" → "Save" и ждёт PUT.
   * @param fromPercent Текущий процент строки.
   * @param toPercent Новый процент строки.
   */
  async updateThresholdPercent(fromPercent: number, toPercent: number): Promise<void> {
    const { tokenAmount } = data.threshold;
    const record = (await this.readDiscounts()).find(
      (item) => item.tokenAmount === tokenAmount && getPercent(item) === fromPercent,
    );
    if (!record) throw new Error(`Строка ${tokenAmount} — ${fromPercent}% не найдена`);
    const row = this.findDiscountRow(tokenAmount, fromPercent);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.editDiscountItem }),
    );
    const amountInput = this.editDiscountModal.locator('input[name="tokenAmount"]');
    const percentInput = this.editDiscountModal.locator('input[name="percentOff"]');
    // Поля заполняются значениями записи: ждём их, чтобы предзаполнение не перезаписало ввод.
    await test.step(`Дождаться значений скидки в окне [порог=${tokenAmount}, процент=${fromPercent}]`, async () => {
      await expect(amountInput).toHaveValue(String(tokenAmount));
      await expect(percentInput).toHaveValue(String(fromPercent));
    });
    await this.fill(percentInput, String(toPercent));
    const savedPath = `${purchaseData.api.discounts}/${record.id}`;
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === savedPath &&
        response.ok(),
    );
    this.editedThresholdId = record.id;
    await this.click(
      this.editDiscountModal
        .locator('app-button')
        .filter({ hasText: new RegExp(`^\\s*${data.saveButton}\\s*$`) }),
    );
    await saved;
    await this.waitFor(amountInput, 'hidden');
    await this.waitFor(this.findDiscountRow(tokenAmount, toPercent));
  }

  /**
   * Удаляет строку 10 — 10% через меню строки и окно "DELETE THIS DISCOUNT?".
   */
  async deleteLowerDiscount(): Promise<void> {
    const { tokenAmount, percentOff } = data.lowerDiscount;
    this.lowerDiscountDeleted = true;
    await this.deleteDiscountRow(this.findDiscountRow(tokenAmount, percentOff));
  }

  /**
   * Добавляет строку скидки через "Add discount" и ждёт POST.
   * @param tokenAmount Порог "For Purchasing At Once More Than".
   * @param percentOff Значение "% Off" целым числом.
   */
  async addDiscountRow(tokenAmount: number, percentOff: number): Promise<void> {
    await this.waitFor(this.page.locator('app-change-token-discount'), 'detached');
    await this.click(this.page.getByText(purchaseData.addDiscountButton, { exact: true }));
    const amountInput = this.addDiscountModal.locator('input[name="tokenAmount"]');
    await this.waitFor(amountInput);
    await this.fill(amountInput, String(tokenAmount));
    await this.fill(this.addDiscountModal.locator('input[name="percentOff"]'), String(percentOff));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === purchaseData.api.discounts &&
        response.ok(),
    );
    await this.click(
      this.addDiscountModal
        .locator('app-button')
        .filter({ hasText: new RegExp(`^\\s*${data.addButton}\\s*$`) }),
    );
    await saved;
    await this.waitFor(amountInput, 'hidden');
  }

  /**
   * Cleanup: закрывает окно скидки, оставшееся открытым после ошибки, — оно перекрывает меню и строки таблицы.
   */
  async closeLeftDiscountModal(): Promise<void> {
    const modalAmount = this.addDiscountModal.locator('input[name="tokenAmount"]');
    if (!(await modalAmount.isVisible())) return;
    await this.click(this.addDiscountModal.locator('app-modal-close-button'));
    await this.waitFor(modalAmount, 'hidden');
  }

  /**
   * Cleanup: возвращает строке порога 50 исходные 25% и добавляет 10 — 10%, если их менял этот прогон.
   */
  async restoreDiscounts(): Promise<void> {
    if (this.editedThresholdId === undefined && !this.lowerDiscountDeleted) return;
    await this.closeLeftDiscountModal();
    await this.openDiscountSystem();
    const records = await this.readDiscounts();
    const edited = records.find((record) => record.id === this.editedThresholdId);
    if (edited && getPercent(edited) !== data.threshold.originalPercent)
      await this.updateThresholdPercent(getPercent(edited), data.threshold.originalPercent);
    const { tokenAmount, percentOff } = data.lowerDiscount;
    if (this.lowerDiscountDeleted && !hasDiscount(records, tokenAmount, percentOff))
      await this.addDiscountRow(tokenAmount, percentOff);
  }

  /**
   * Cleanup: проверяет, что строки порогов 10 и 50 в "DISCOUNT SYSTEM" совпадают со снимком до подготовки.
   * Другие пороги не сравниваются: их могут добавлять параллельные прогоны других кейсов.
   */
  override async checkDiscountsRestored(): Promise<void> {
    if (!this.baselineDiscounts) return;
    if (this.editedThresholdId === undefined && !this.lowerDiscountDeleted) return;
    await this.checkDeepEqual(
      filterCaseRows((await this.readDiscounts()).map(formatDiscount)),
      filterCaseRows(this.baselineDiscounts),
      'Строки порогов 10 и 50 в "DISCOUNT SYSTEM" после Cleanup',
    );
  }

  /**
   * Вводит количество токенов в "Tokens to add" и ждёт пересчёта "Subtotal" для этого количества.
   * @param tokens Количество токенов.
   */
  async fillTokens(tokens: number): Promise<void> {
    await this.fill(this.wizardStep.locator('input[name="tokensToAdd"]'), String(tokens));
    const subtotal = `$${(tokens * data.tokenPrice).toLocaleString('en-US', {
      minimumFractionDigits: 2,
    })}`;
    await this.waitFor(
      this.findPairValue('Subtotal').filter({
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(subtotal)}\\s*$`),
      }),
    );
  }

  /**
   * Сценарий AA-901028-001: подсказка о скидке видна от 90% порога до порога, учитывает единственное
   * число "token" и скрыта при достижении порога, где применяется скидка 5%.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDiscountHint({
    refillBalanceDiscountHintPage: page,
    expectedResult,
  }: RefillBalanceDiscountHintFixtures): Promise<void> {
    // Шаг 1: 45 в "Tokens to add".
    await page.fillTokens(data.tokens.step1);
    // 1.1: "Add 5 more tokens to get 5% discount".
    await page.checkText(
      page.discountHint,
      formatHintPattern(data.hints.step1),
      data.expected.hintFiveTokens,
    );
    // Шаг 2: 44.
    await page.fillTokens(data.tokens.step2);
    // 2.1: подсказка скрыта.
    await page.checkElementCount(page.discountHint, 0, data.expected.hintHiddenBelow);
    // Шаг 3: 49.
    await page.fillTokens(data.tokens.step3);
    // 3.1: "Add 1 more token to get 5% discount".
    await page.checkText(
      page.discountHint,
      formatHintPattern(data.hints.step3),
      data.expected.hintOneToken,
    );
    // Шаг 4: 50.
    await page.fillTokens(data.tokens.step4);
    // 4.1: "Discount" — $50.00 (значение содержит ещё "Learn more").
    await page.checkText(
      page.findPairValue('Discount'),
      new RegExp(`^\\s*${formatRegExpLiteral(data.discountAmount)}(?:\\s|$)`),
      data.expected.discountAmount,
    );
    // 4.2: подсказка скрыта.
    await page.checkElementCount(page.discountHint, 0, expectedResult);
  }
}
