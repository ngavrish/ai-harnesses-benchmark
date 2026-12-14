import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { TOKEN_DISCOUNT_PURCHASE as data } from '../testdata/tokenDiscountPurchase.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';
import { WebPageObject } from './WebPageObject.js';

type TokenDiscountPurchaseFixtures = Parameters<
  Parameters<typeof import('../testdata/tokenDiscountPurchaseFixtures.js').test>[2]
>[0];

/** Строка скидки из API администратора. */
export type DiscountRecord = { id: number; tokenAmount: number; percentOff: string | number };

/**
 * Экранирует текст для точного совпадения в регулярном выражении.
 * @param text Исходный текст.
 * @returns Текст с экранированными спецсимволами.
 */
export function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Приводит скидку к виду "порог — процент" для сравнения таблиц.
 * @param record Строка скидки из API.
 * @returns Текстовое представление строки.
 */
export function formatDiscount(record: DiscountRecord): string {
  return `${record.tokenAmount} — ${Math.round(Number(record.percentOff) * 100)}%`;
}

/**
 * Определяет строку скидки кейса (7 — 12%).
 * @param record Строка скидки из API.
 * @returns Признак строки кейса.
 */
function isCaseDiscount(record: DiscountRecord): boolean {
  return formatDiscount(record) === `${data.discount.tokenAmount} — ${data.discount.percentOff}%`;
}

/** "DISCOUNT SYSTEM" администратора и окно "1. ADD TOKENS" техника A во второй сессии. */
export class TokenDiscountPurchasePage extends WebPageObject {
  /** Браузерный контекст второй сессии техника A. */
  private technicianContext?: BrowserContext;

  /** Страница "Customers" техника A во второй сессии. */
  private technician?: SupportedVehiclesPage;

  /** Строки таблицы скидок до шага 1 (без строки кейса). */
  protected baselineDiscounts?: string[];

  /** Признак, что этот прогон отправил окно "ADD DISCOUNT" и строка 7 — 12% может быть его. */
  protected discountSubmitted = false;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки таблицы "DISCOUNT SYSTEM".
   * @returns Локатор строк таблицы скидок.
   */
  get discountRows(): Locator {
    return this.page.locator('app-discount-system app-table-body-row');
  }

  /**
   * Находит строку скидки кейса по порогу "For Purchasing At Once More Than".
   * @returns Локатор строки с порогом 7.
   */
  get caseDiscountRow(): Locator {
    return this.discountRows.filter({
      has: this.page.locator('.token-amount-text', {
        hasText: new RegExp(`^\\s*${data.discount.tokenAmount}\\s*$`),
      }),
    });
  }

  /**
   * Находит окно "ADD DISCOUNT".
   * @returns Локатор окна добавления скидки.
   */
  get addDiscountModal(): Locator {
    return this.page.locator('app-change-token-discount app-modal');
  }

  /**
   * Возвращает браузерную страницу техника A.
   * @returns Страница второй сессии.
   */
  get technicianPage(): Page {
    if (!this.technician) throw new Error('Сессия техника A не открыта');
    return this.technician.page;
  }

  /**
   * Находит видимый шаг мастера "Refill balance" техника.
   * @returns Локатор текущего шага мастера.
   */
  get wizardStep(): Locator {
    return this.technicianPage.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит значение строки расчёта окна "1. ADD TOKENS".
   * @param key Название строки: "Subtotal", "Discount".
   * @returns Локатор значения строки.
   */
  findPairValue(key: string): Locator {
    return this.wizardStep
      .locator('app-pair')
      .filter({
        has: this.technicianPage.locator('app-pair-key', {
          hasText: new RegExp(`^\\s*${key}\\s*$`),
        }),
      })
      .locator('app-pair-content');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться поля глобального поиска [локатор=${'#searchFormInput'}]`, async () => {
      const search = this.page.locator('#searchFormInput');
      const shown = await search.waitFor({ timeout: data.loginTimeoutMs }).then(
        () => true,
        () => false,
      );
      if (shown) return;
      // Стенд иногда оставляет портал на заставке загрузки после входа: один раз перезагружаем страницу.
      await this.page.reload({ timeout: data.loginTimeoutMs });
      await search.waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Читает строки скидок запросом сессии администратора.
   * @returns Строки таблицы "DISCOUNT SYSTEM".
   */
  readDiscounts(): Promise<DiscountRecord[]> {
    return test.step(`Прочитать скидки [api=${data.api.discounts}]`, async () => {
      const { baseUrl } = data.adminCredentials;
      const response = await this.page.request.get(new URL(data.api.discounts, baseUrl).href);
      if (!response.ok()) throw new Error(`Скидки не прочитаны: ${response.status()}`);
      return ((await response.json()) as { records: DiscountRecord[] }).records;
    });
  }

  /**
   * Находит строки с порогом в диапазоне 0–9, которых не должно быть перед шагом 1.
   * @returns Строки скидок с порогом 0–9.
   */
  async findRangeDiscounts(): Promise<DiscountRecord[]> {
    const { min, max } = data.freeRange;
    return (await this.readDiscounts()).filter(
      (record) => record.tokenAmount >= min && record.tokenAmount <= max,
    );
  }

  /**
   * Открывает "Billing" → "Tokens" и вкладку "DISCOUNT SYSTEM", ждёт все строки таблицы.
   */
  async openDiscountSystem(): Promise<void> {
    // При ширине 1280 боковое меню администратора свёрнуто: клики по пунктам перехватываются.
    const hamburger = this.page.locator('div.hamburger');
    await this.waitFor(hamburger);
    if (!(await hamburger.evaluate((element) => element.classList.contains('open')))) {
      await this.click(hamburger);
      await this.waitFor(this.page.locator('div.hamburger.open'));
    }
    await this.click(this.page.getByText(data.billingMenu, { exact: true }).first());
    await this.click(this.page.locator(`a[href="${data.routes.tokens}"]`));
    await test.step(`Дождаться страницы токенов [путь=${data.routes.tokensSettings}]`, async () => {
      await this.page.waitForURL(new RegExp(data.routes.tokensSettings), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(
      this.page
        .getByRole('listitem')
        .filter({ hasText: 'Price per token' })
        .filter({ hasText: data.pricePerToken }),
    );
    await this.click(this.page.locator(`a[href="${data.routes.discounts}"]`));
    const records = await this.readDiscounts();
    await test.step(`Дождаться строк скидок [количество=${records.length}]`, async () => {
      await expect(this.discountRows).toHaveCount(records.length, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет Preconditions: администратор на "DISCOUNT SYSTEM" без строк 0–9,
   * техник A во второй сессии на странице "Customers".
   * @param browser Браузер теста для второй сессии.
   */
  async prepareCase(browser: Browser): Promise<void> {
    await this.logIn();
    // Строки 0–9 мог добавить параллельный прогон этого кейса: ждём, пока он их уберёт.
    await test.step(`Дождаться таблицы без порогов 0–9 [ожидание_мс=${data.foreignRowsWaitMs}]`, () =>
      expect
        .poll(async () => (await this.findRangeDiscounts()).map(formatDiscount), {
          timeout: data.foreignRowsWaitMs,
          intervals: [5000],
        })
        .toEqual([]));
    this.baselineDiscounts = (await this.readDiscounts()).map(formatDiscount).sort();
    await this.openDiscountSystem();
    this.technicianContext = await browser.newContext();
    this.technician = new SupportedVehiclesPage(await this.technicianContext.newPage());
    await this.technician.prepareCase();
  }

  /**
   * Шаги 1–3: добавляет скидку через окно "ADD DISCOUNT" и ждёт сохранения.
   */
  async addDiscount(): Promise<void> {
    await this.click(this.page.getByText(data.addDiscountButton, { exact: true }));
    const amountInput = this.addDiscountModal.locator('input[name="tokenAmount"]');
    await this.waitFor(amountInput);
    await this.fill(amountInput, String(data.discount.tokenAmount));
    await this.fill(
      this.addDiscountModal.locator('input[name="percentOff"]'),
      String(data.discount.percentOff),
    );
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.discounts &&
        response.ok(),
    );
    this.discountSubmitted = true;
    await this.click(
      this.addDiscountModal.locator('app-button').filter({ hasText: /^\s*Add\s*$/ }),
    );
    await saved;
  }

  /**
   * Шаги 4–5: открывает "Refill balance" техника A и подтверждает пароль в окне "CONFIRMATION".
   */
  async openAddTokens(): Promise<void> {
    const page = this.technicianPage;
    await this.click(page.locator('[title^="Your company balance"]').first());
    await this.click(page.getByText(data.refillBalanceItem, { exact: true }));
    const password = page.getByPlaceholder('Enter password');
    await this.waitFor(password);
    await this.fill(password, data.confirmationPassword, { sensitive: true });
    await this.click(page.getByText('Confirm', { exact: true }));
    // Пароль проверяет сервер: на медленном стенде окно открывается дольше обычного ожидания элемента.
    await test.step(`Дождаться окна "1. ADD TOKENS" [поле=${'tokensToAdd'}]`, async () => {
      await this.wizardStep
        .locator('input[name="tokensToAdd"]')
        .waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Шаг 6: вводит количество токенов в поле "Tokens to add".
   */
  async fillTokensToAdd(): Promise<void> {
    await this.fill(this.wizardStep.locator('input[name="tokensToAdd"]'), String(data.tokensToAdd));
  }

  /**
   * Cleanup: закрывает окно "1. ADD TOKENS" крестиком, не нажимая "Next".
   */
  async closeAddTokens(): Promise<void> {
    if (!this.technician) return;
    const tokensInput = this.wizardStep.locator('input[name="tokensToAdd"]');
    if (!(await tokensInput.isVisible())) return;
    await this.click(this.wizardStep.locator('app-modal-close-button'));
    await this.waitFor(tokensInput, 'hidden');
  }

  /**
   * Cleanup: удаляет строку 7 — 12% через меню с тремя точками и окно "DELETE THIS DISCOUNT?".
   */
  async deleteCaseDiscount(): Promise<void> {
    // Строку 7 — 12%, которую этот прогон не добавлял, держит параллельный прогон: её не трогаем.
    if (!this.discountSubmitted) return;
    if (!(await this.readDiscounts()).some(isCaseDiscount)) return;
    await this.openDiscountSystem();
    await this.deleteDiscountRow(this.caseDiscountRow);
  }

  /**
   * Удаляет строку скидки через меню с тремя точками и окно "DELETE THIS DISCOUNT?".
   * @param row Локатор удаляемой строки таблицы "DISCOUNT SYSTEM".
   */
  async deleteDiscountRow(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.deleteDiscountItem }),
    );
    const modal = this.page.locator('app-delete-modal app-modal-responsive');
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(data.api.discounts) &&
        response.ok(),
    );
    await this.click(modal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
    await deleted;
    await this.waitFor(row, 'detached');
  }

  /**
   * Cleanup: проверяет, что строки 7 — 12% нет, а остальные строки не изменились.
   */
  async checkDiscountsRestored(): Promise<void> {
    // Без снимка таблицы (Preconditions не дошли до него) сравнивать не с чем.
    if (!this.baselineDiscounts || !this.discountSubmitted) return;
    const records = await this.readDiscounts();
    await this.checkEqual(
      records.some(isCaseDiscount),
      false,
      'Строка 7 — 12% в "DISCOUNT SYSTEM"',
    );
    await this.checkDeepEqual(
      records.map(formatDiscount).sort(),
      this.baselineDiscounts,
      'Остальные строки "DISCOUNT SYSTEM"',
    );
  }

  /**
   * Закрывает вторую сессию техника A и забывает её страницу.
   */
  async closeTechnicianSession(): Promise<void> {
    const context = this.technicianContext;
    this.technicianContext = undefined;
    this.technician = undefined;
    await context?.close();
  }

  /**
   * Сценарий AA-901348-001: добавленная скидка 7 — 12% применяется к покупке 9 токенов техником.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDiscountApplied({
    tokenDiscountPurchasePage: page,
    expectedResult,
  }: TokenDiscountPurchaseFixtures): Promise<void> {
    const rowsBefore = await page.discountRows.count();
    // Шаги 1–3: "Add discount" → 7 и 12% → "Add".
    await page.addDiscount();
    // 3.1: новая строка 7 — 12%.
    await page.checkElementCount(page.discountRows, rowsBefore + 1, data.expected.discountRow);
    await page.checkText(
      page.caseDiscountRow.locator('.token-amount-text'),
      new RegExp(`^\\s*${data.discount.tokenAmount}\\s*$`),
      data.expected.discountRow,
    );
    await page.checkText(
      page.caseDiscountRow.locator('app-table-body-cell').nth(1),
      new RegExp(`^\\s*${data.discount.percentOff}%\\s*$`),
      data.expected.discountRow,
    );
    // Шаги 4–6: техник A открывает "Refill balance", подтверждает пароль и вводит 9 токенов.
    await page.openAddTokens();
    await page.fillTokensToAdd();
    // 6.1: Subtotal $180.00, Discount $21.60 (значение Discount содержит ещё "Learn more").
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
