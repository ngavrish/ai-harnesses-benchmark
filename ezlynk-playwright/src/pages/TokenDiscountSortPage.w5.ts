import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { TOKEN_DISCOUNT_SORT as data } from '../testdata/tokenDiscountSort.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type TokenDiscountSortFixtures = Parameters<
  Parameters<typeof import('../testdata/tokenDiscountSortFixtures.w5.js').test>[2]
>[0];

/** Столбец таблицы "DISCOUNT SYSTEM", по которому выполняется сортировка. */
type SortColumn = keyof typeof data.columns;

/** Направление сортировки в запросе sortDir. */
type SortDirection = 'asc' | 'desc';

/** Строка скидки из ответа, который получило приложение; percentOff — доля (0.25 для 25%). */
type DiscountRecord = { id: number; tokenAmount: number; percentOff: string | number };

/** Числовые значения строки таблицы: порог токенов и процент скидки. */
type DiscountValues = { tokenAmount: number; percentOff: number };

/**
 * Переводит строку скидки API в числовые значения таблицы.
 * @param record Строка скидки из API.
 * @returns Порог токенов и процент скидки в процентах.
 */
function convertRecord(record: DiscountRecord): DiscountValues {
  return {
    tokenAmount: Number(record.tokenAmount),
    percentOff: Math.round(Number(record.percentOff) * 10000) / 100,
  };
}

/**
 * Переводит текст ячейки таблицы в число; ячейка без цифр даёт NaN, а не 0,
 * иначе пустой столбец выглядел бы упорядоченным.
 * @param text Текст ячейки, например "25%".
 * @returns Числовое значение ячейки или NaN.
 */
function convertCellText(text: string): number {
  const digits = text.replace(/[^\d.]/g, '');
  return digits ? Number(digits) : NaN;
}

/**
 * Определяет, совпадает ли строка API со строкой скидки кейса.
 * @param record Строка скидки из API.
 * @param discount Порог и процент строки кейса.
 * @returns Признак совпадения порога и процента.
 */
function isSameDiscount(record: DiscountRecord, discount: DiscountValues): boolean {
  const values = convertRecord(record);
  return values.tokenAmount === discount.tokenAmount && values.percentOff === discount.percentOff;
}

/** Таблица "DISCOUNT SYSTEM" администратора на странице "Tokens Billing Info". */
export class TokenDiscountSortPage extends WebPageObject {
  /** Идентификаторы и значения строк, добавленных этим прогоном в Preconditions. */
  private readonly addedDiscounts: Array<{ id: number } & DiscountValues> = [];

  /** Строки последнего GET скидок, который отправило приложение; таблица показывает их в том же порядке. */
  private shownRecords: DiscountRecord[] = [];

  /** Сортировка, которую запросил последний клик по заголовку (до получения ответа). */
  private requestedSort?: { column: SortColumn; direction: SortDirection };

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
   * Находит окно "ADD DISCOUNT".
   * @returns Локатор окна добавления скидки.
   */
  get addDiscountModal(): Locator {
    return this.page.locator('app-change-token-discount app-modal');
  }

  /**
   * Находит заголовок столбца таблицы "DISCOUNT SYSTEM".
   * @param column Столбец: "% Off" или "For Purchasing At Once More Than".
   * @returns Локатор нажимаемой ячейки заголовка.
   */
  findHeader(column: SortColumn): Locator {
    const { header } = data.columns[column];
    return this.page.locator('app-discount-system app-table-header-cell .cell').filter({
      has: this.page.locator('.cell-name', {
        hasText: new RegExp(`^\\s*${header.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`),
      }),
    });
  }

  /**
   * Находит строку таблицы по порогу и проценту скидки.
   * @param discount Порог токенов и процент скидки.
   * @returns Локатор строки скидки.
   */
  findDiscountRow(discount: DiscountValues): Locator {
    return this.discountRows
      .filter({
        has: this.page.locator('.token-amount-text', {
          hasText: new RegExp(`^\\s*${discount.tokenAmount}\\s*$`),
        }),
      })
      .filter({
        has: this.page.locator('app-table-body-cell', {
          hasText: new RegExp(`^\\s*${discount.percentOff}\\s*%\\s*$`),
        }),
      });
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
      await this.page.locator('#searchFormInput').waitFor({ timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Читает числовые значения порога и процента всех отображаемых строк таблицы.
   * @returns Значения строк в порядке отображения.
   */
  readTableRows(): Promise<DiscountValues[]> {
    return test.step(`Прочитать строки таблицы [локатор=${this.discountRows}]`, async () => {
      const cells = await this.discountRows.evaluateAll((rows) =>
        rows.map((row) => ({
          tokenAmount: row.querySelector('.token-amount-text')?.textContent ?? '',
          percentOff: row.querySelectorAll('app-table-body-cell')[1]?.textContent ?? '',
        })),
      );
      return cells.map((cell) => ({
        tokenAmount: convertCellText(cell.tokenAmount),
        percentOff: convertCellText(cell.percentOff),
      }));
    });
  }

  /**
   * Ждёт, пока таблица покажет строки ответа в том же порядке, и запоминает эти строки.
   * @param response Ответ на GET строк скидок, который отправило приложение.
   */
  async waitForRowsOrder(response: Response): Promise<void> {
    const body = (await response.json()) as { records: DiscountRecord[] };
    const expected = body.records.map(convertRecord);
    this.shownRecords = body.records;
    await test.step(`Дождаться порядка строк из ответа [адрес=${response.url()}]`, () =>
      expect.poll(() => this.readTableRows(), { timeout: data.loginTimeoutMs }).toEqual(expected));
  }

  /**
   * Подключает ожидание GET строк скидок, при необходимости с заданной сортировкой.
   * @param sort Ожидаемые sortBy и sortDir; без него подходит любой GET строк скидок.
   * @returns Ответ GET строк скидок.
   */
  waitForDiscountsResponse(sort?: { sortBy: string; sortDir: SortDirection }): Promise<Response> {
    return this.waitForResponse(this.page, (response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === data.api.discounts &&
        response.ok() &&
        (!sort ||
          (url.searchParams.get('sortBy') === sort.sortBy &&
            url.searchParams.get('sortDir') === sort.sortDir))
      );
    });
  }

  /**
   * Открывает "Billing" → "Tokens" и ждёт вкладку "TOKENS SETTINGS".
   */
  async openTokensSettingsFromMenu(): Promise<void> {
    // При ширине 1280 боковое меню администратора свёрнуто: клики по пунктам перехватываются.
    const hamburger = this.page.locator('div.hamburger');
    await this.waitFor(hamburger);
    if (!(await hamburger.evaluate((element) => element.classList.contains('open')))) {
      await this.click(hamburger);
      await this.waitFor(this.page.locator('div.hamburger.open'));
    }
    await this.click(this.page.getByText(data.billingMenu, { exact: true }).first());
    await this.click(this.page.locator(`a[href="${data.routes.tokens}"]`));
    await this.waitForTokensSettings();
  }

  /**
   * Ждёт адрес вкладки "TOKENS SETTINGS" и ссылку на вкладку "DISCOUNT SYSTEM".
   */
  async waitForTokensSettings(): Promise<void> {
    await test.step(`Дождаться вкладки настроек токенов [путь=${data.routes.tokensSettings}]`, async () => {
      await this.page.waitForURL(new RegExp(data.routes.tokensSettings), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.page.locator(`a[href="${data.routes.discounts}"]`));
  }

  /**
   * Открывает вкладку "TOKENS SETTINGS" со вкладки "DISCOUNT SYSTEM".
   */
  async openTokensSettings(): Promise<void> {
    await this.click(this.page.locator(`a[href="${data.routes.tokensSettings}"]`));
    await this.waitForTokensSettings();
  }

  /**
   * Шаг 1: открывает вкладку "DISCOUNT SYSTEM" и ждёт строки из её первого запроса.
   */
  async openDiscountSystem(): Promise<void> {
    const loaded = this.waitForDiscountsResponse();
    await this.click(this.page.locator(`a[href="${data.routes.discounts}"]`));
    const response = await loaded;
    await test.step(`Дождаться вкладки скидок [путь=${data.routes.discounts}]`, async () => {
      await this.page.waitForURL(new RegExp(data.routes.discounts), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitForRowsOrder(response);
  }

  /**
   * Перезагружает открытую вкладку "DISCOUNT SYSTEM" и ждёт строки из GET, который отправит
   * приложение.
   */
  async loadDiscountRows(): Promise<void> {
    const loaded = this.waitForDiscountsResponse();
    await test.step(`Открыть вкладку скидок заново [путь=${data.routes.discounts}]`, async () => {
      await this.page.reload({ timeout: data.loginTimeoutMs });
    });
    await this.waitForRowsOrder(await loaded);
  }

  /**
   * Определяет, показана ли в таблице строка с заданными порогом и процентом.
   * @param discount Порог токенов и процент скидки.
   * @returns Признак наличия строки на экране.
   */
  hasDiscountRow(discount: DiscountValues): Promise<boolean> {
    return test.step(`Прочитать наличие строки [порог=${discount.tokenAmount}, процент=${discount.percentOff}]`, async () =>
      (await this.findDiscountRow(discount).count()) > 0);
  }

  /**
   * Добавляет скидку через окно "ADD DISCOUNT" и запоминает её идентификатор для Cleanup.
   * @param discount Порог токенов и процент скидки.
   */
  async addDiscount(discount: DiscountValues): Promise<void> {
    const before = new Set(this.shownRecords.map((record) => record.id));
    await this.click(this.page.getByText(data.addDiscountButton, { exact: true }));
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
        new URL(response.url()).pathname === data.api.discounts,
    );
    await this.click(
      this.addDiscountModal.locator('app-button').filter({ hasText: /^\s*Add\s*$/ }),
    );
    const savedResponse = await saved;
    if (!savedResponse.ok())
      throw new Error(
        `Скидка ${discount.tokenAmount} — ${discount.percentOff}% отклонена: ${savedResponse.status()}`,
      );
    await this.waitFor(amountInput, 'hidden');
    // Id новой строки — из GET, который приложение отправит после перезагрузки вкладки.
    await this.loadDiscountRows();
    const added = this.shownRecords.find(
      (record) => !before.has(record.id) && isSameDiscount(record, discount),
    );
    if (!added)
      throw new Error(`Скидка ${discount.tokenAmount} — ${discount.percentOff}% не добавлена`);
    this.addedDiscounts.push({ id: added.id, ...discount });
    await this.waitFor(this.findDiscountRow(discount));
  }

  /**
   * Preconditions: вход администратора, "Billing" → "Tokens"; недостающие строки
   * 10 — 10%, 50 — 25%, 200 — 50% добавляются, затем открыта вкладка "TOKENS SETTINGS".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openTokensSettingsFromMenu();
    // Наличие базовых строк — по таблице "DISCOUNT SYSTEM" на экране.
    await this.openDiscountSystem();
    const missing: DiscountValues[] = [];
    for (const discount of data.baselineDiscounts)
      if (!(await this.hasDiscountRow(discount))) missing.push(discount);
    for (const discount of missing) await this.addDiscount(discount);
    await this.openTokensSettings();
  }

  /**
   * Шаги 2–5: нажимает заголовок столбца, ждёт GET с sortBy/sortDir и строки в порядке ответа.
   * @param column Столбец, заголовок которого нажимается.
   * @param direction Направление, которое должен запросить клик.
   */
  async clickSortHeader(column: SortColumn, direction: SortDirection): Promise<void> {
    const sorted = this.waitForDiscountsResponse({
      sortBy: data.columns[column].sortBy,
      sortDir: direction,
    });
    this.requestedSort = { column, direction };
    await this.click(this.findHeader(column));
    await this.waitForRowsOrder(await sorted);
  }

  /**
   * Проверяет, что значения столбца во всех строках таблицы упорядочены в заданном направлении.
   * @param column Проверяемый столбец.
   * @param direction Ожидаемое направление: asc — неубывание, desc — невозрастание.
   * @param expectedResult Текст пункта Expected results с его номером.
   */
  async checkRowsOrder(
    column: SortColumn,
    direction: SortDirection,
    expectedResult: string,
  ): Promise<void> {
    const values = (await this.readTableRows()).map((row) => row[column]);
    const ordered = [...values].sort((a, b) => (direction === 'asc' ? a - b : b - a));
    await this.checkDeepEqual(
      values,
      ordered,
      `Столбец ${data.columns[column].header} (${direction})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: одним кликом по "For Purchasing At Once More Than" возвращает сортировку по
   * возрастанию, если тест её менял и она не равна этой.
   */
  async restoreSort(): Promise<void> {
    if (!this.requestedSort) return;
    // Фактическая сортировка — в адресе вкладки (sortBy/sortDir), а не в последнем запрошенном клике.
    const url = new URL(this.page.url());
    if (!url.pathname.startsWith(data.routes.discounts)) return;
    const sortBy = url.searchParams.get('sortBy') ?? data.columns.tokenAmount.sortBy;
    const sortDir = url.searchParams.get('sortDir') ?? 'asc';
    if (sortBy === data.columns.tokenAmount.sortBy && sortDir === 'asc') return;
    await this.clickSortHeader('tokenAmount', 'asc');
  }

  /**
   * Cleanup: удаляет только строки, добавленные этим прогоном, через меню с тремя точками
   * → "Delete discount" → "Delete".
   */
  async deleteAddedDiscounts(): Promise<void> {
    for (const discount of this.addedDiscounts) {
      if (!new URL(this.page.url()).pathname.startsWith(data.routes.discounts)) {
        if (!new URL(this.page.url()).pathname.startsWith(data.routes.tokens))
          await this.openTokensSettingsFromMenu();
        await this.openDiscountSystem();
      } else await this.loadDiscountRows();
      // Строка этого прогона — по id в ответе приложению; таблица показывает строки в том же порядке.
      const index = this.shownRecords.findIndex((record) => record.id === discount.id);
      if (index < 0) continue;
      const row = this.discountRows.nth(index);
      await this.checkDeepEqual(
        (await this.readTableRows())[index],
        { tokenAmount: discount.tokenAmount, percentOff: discount.percentOff },
        `Строка скидки ${discount.id} на экране`,
      );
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
          new URL(response.url()).pathname.startsWith(data.api.discounts),
      );
      await this.click(modal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
      const response = await deleted;
      if (!response.ok() || !new URL(response.url()).pathname.endsWith(`/${discount.id}`))
        throw new Error(`Удаление скидки ${discount.id} не выполнено: ${response.url()}`);
      await this.waitFor(modal, 'hidden');
    }
  }

  /**
   * Cleanup: перезагружает вкладку "DISCOUNT SYSTEM" и проверяет, что строк, добавленных этим
   * прогоном, в ответе приложению и в таблице больше нет.
   */
  async checkAddedDiscountsDeleted(): Promise<void> {
    if (!this.addedDiscounts.length) return;
    if (new URL(this.page.url()).pathname.startsWith(data.routes.discounts))
      await this.loadDiscountRows();
    else {
      if (!new URL(this.page.url()).pathname.startsWith(data.routes.tokens))
        await this.openTokensSettingsFromMenu();
      await this.openDiscountSystem();
    }
    const ids = new Set(this.shownRecords.map((record) => record.id));
    await this.checkDeepEqual(
      this.addedDiscounts.filter((discount) => ids.has(discount.id)),
      [],
      'Добавленные строки "DISCOUNT SYSTEM"',
    );
  }

  /**
   * Сценарий AA-901347-001: клики по заголовкам "% Off" и "For Purchasing At Once More Than"
   * упорядочивают строки по выбранному столбцу и направлению.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDiscountSorting({
    tokenDiscountSortPage: page,
    expectedResult,
  }: TokenDiscountSortFixtures): Promise<void> {
    // Шаг 1: вкладка "DISCOUNT SYSTEM".
    await page.openDiscountSystem();
    // Шаг 2 → 2.1: "% Off" по возрастанию.
    await page.clickSortHeader('percentOff', 'asc');
    await page.checkRowsOrder('percentOff', 'asc', data.expected.percentAsc);
    // Шаг 3 → 3.1: "% Off" по убыванию.
    await page.clickSortHeader('percentOff', 'desc');
    await page.checkRowsOrder('percentOff', 'desc', data.expected.percentDesc);
    // Шаг 4 → 4.1: порог по возрастанию.
    await page.clickSortHeader('tokenAmount', 'asc');
    await page.checkRowsOrder('tokenAmount', 'asc', data.expected.tokenAmountAsc);
    // Шаг 5 → 5.1: порог по убыванию.
    await page.clickSortHeader('tokenAmount', 'desc');
    await page.checkRowsOrder('tokenAmount', 'desc', expectedResult);
  }
}
