import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_CUSTOMER_BALANCE_HISTORY as data } from '../testdata/adminCustomerBalanceHistory.js';
import { WebPageObject } from './WebPageObject.js';

type AdminCustomerBalanceHistoryFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCustomerBalanceHistoryFixtures.js').test>[2]
>[0];

/** Транзакция отчёта GET GenerateReport. */
type ReportRecord = {
  id: number;
  date: string;
  transactionTypeName: string;
  balanceRefillTypeName: string | null;
  balanceChange: number;
};

/** Сохранённое изменение баланса из Preconditions: количество кредитов и окно времени сохранения. */
type SavedAdjustment = { credits: number; startedAt: number; savedAt: number };

/**
 * Раздел "Users Credit Balance" администратора AA и страница "Balance history report" кастомера
 * (AA-901247-001): Preconditions начисляют кастомеру 1 кредит и списывают 1 кредит, шаг 1 открывает отчёт.
 */
export class AdminCustomerBalanceHistoryPage extends WebPageObject {
  /** Сохранённые изменения баланса: по ним находятся свои транзакции и выполняется Cleanup. */
  readonly adjustments: SavedAdjustment[] = [];

  /**
   * Связывает страницу администратора с браузерной страницей и Email кастомера кейса.
   * @param page Браузерная страница администратора.
   * @param customerEmail Email кастомера кейса ({{TECH_B_EMAIL}}).
   */
  constructor(
    readonly page: Page,
    readonly customerEmail: string,
  ) {
    super();
  }

  /**
   * Находит поле "Search by name, email" раздела "Users Credit Balance".
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('app-table-filter-search').getByPlaceholder(data.texts.search);
  }

  /**
   * Находит строку кастомера кейса по ячейке Email.
   * @returns Локатор строки.
   */
  get customerRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page
        .locator('app-table-body-cell')
        .nth(1)
        .filter({
          hasText: new RegExp(
            `^\\s*${this.customerEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
          ),
        }),
    });
  }

  /**
   * Находит кнопку строки кастомера по тексту.
   * @param name Текст кнопки.
   * @returns Локатор кнопки.
   */
  findRowButton(name: string): Locator {
    return this.customerRow.locator('app-button').filter({ hasText: name });
  }

  /**
   * Находит окно "ADD CREDITS".
   * @returns Локатор окна.
   */
  get addCreditsModal(): Locator {
    return this.page.locator('app-add-credits-modal');
  }

  /**
   * Находит кнопку нижней панели окна "ADD CREDITS".
   * @param name Текст кнопки.
   * @returns Локатор кнопки.
   */
  findModalButton(name: string): Locator {
    return this.addCreditsModal.locator('app-modal-footer app-button').filter({ hasText: name });
  }

  /**
   * Находит заголовок страницы отчёта — последнюю "хлебную крошку".
   * @returns Локатор заголовка.
   */
  get pageHeader(): Locator {
    return this.page.locator('app-breadcrumbs [test-id="breadcrumb_item_last"]');
  }

  /**
   * Находит поле выбора периода отчёта.
   * @returns Локатор текста поля.
   */
  get periodField(): Locator {
    return this.page.locator('app-range-dropdown-datepicker .content');
  }

  /**
   * Находит заголовок раздела "REPORT SUMMARY".
   * @returns Локатор заголовка.
   */
  get reportSummaryTitle(): Locator {
    return this.page
      .locator('app-panel-header .title')
      .filter({ hasText: data.texts.reportSummary });
  }

  /**
   * Находит значение "Date range" раздела "REPORT SUMMARY".
   * @returns Локатор значения.
   */
  get dateRangeValue(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', {
          hasText: new RegExp(`^\\s*${data.texts.dateRange}\\s*$`),
        }),
      })
      .locator('app-pair-content');
  }

  /**
   * Находит строки списка транзакций отчёта.
   * @returns Локатор строк.
   */
  get transactionRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /** Preconditions: вход администратором, поиск кастомера, начисление 1 кредита и списание 1 кредита. */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openUsersCreditBalance();
    await this.findCustomer();
    await this.submitCredits(data.credits.add);
    await this.submitCredits(data.credits.remove);
  }

  /** Выполняет вход администратором AA. */
  async logIn(): Promise<void> {
    await this.goto(this.page, data.readEnv('WEB_BASE_URL'), { sensitive: true });
    await this.fill(this.page.locator('input[name="email"]'), data.readEnv('ADMIN_EMAIL'), {
      sensitive: true,
    });
    await this.fill(this.page.locator('input[name="password"]'), data.readEnv('ADMIN_PASSWORD'), {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться входа администратора [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith('/wp/'), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /** Открывает раздел "Users Credit Balance" по адресу: в свёрнутом боковом меню пункт скрыт. */
  async openUsersCreditBalance(): Promise<void> {
    const url = new URL(data.routes.usersCreditBalance, data.readEnv('WEB_BASE_URL')).toString();
    await test.step(`Открыть раздел "Users Credit Balance" [путь=${data.routes.usersCreditBalance}]`, async () => {
      await this.page.goto(url, { timeout: data.pageLoadTimeoutMs });
    });
    await this.waitFor(this.searchInput);
  }

  /** Вводит Email кастомера в "Search by name, email" и дожидается единственной строки кастомера. */
  async findCustomer(): Promise<void> {
    const found = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'GET' &&
        data.api.findCustomers.test(new URL(response.url()).pathname),
    );
    await this.fill(this.searchInput, this.customerEmail, { sensitive: true });
    await this.checkEqual(
      (await found).ok(),
      true,
      `Успешность поиска кастомера [поле=${data.texts.search}]`,
    );
    await this.checkElementCount(this.customerRow, 1);
  }

  /**
   * Нажимает "Add credits", вводит количество в "Credits to add", нажимает "Submit" и дожидается сохранения
   * PUT /api/admin/InAppPurchase/<id>/credits и закрытия окна; запоминает окно времени сохранения.
   * @param credits Количество кредитов (отрицательное списывает кредиты).
   */
  async submitCredits(credits: number): Promise<void> {
    await this.click(this.findRowButton(data.texts.addCredits));
    await this.fill(this.addCreditsModal.locator('input[name="creditsToAdd"]'), String(credits));
    const saved = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'PUT' &&
        data.api.credits.test(new URL(response.url()).pathname),
    );
    const startedAt = Date.now();
    await this.click(this.findModalButton(data.texts.submit));
    const ok = (await saved).ok();
    if (ok) this.adjustments.push({ credits, startedAt, savedAt: Date.now() });
    await this.checkEqual(ok, true, `Успешность PUT credits [кредиты=${credits}]`);
    await this.checkElementCount(this.addCreditsModal, 0);
  }

  /** Cleanup: если сохранённые изменения не дали в сумме 0 (списание не прошло), возвращает баланс. */
  async cleanCase(): Promise<void> {
    const net = this.adjustments.reduce((sum, item) => sum + item.credits, 0);
    if (net === 0) return;
    await this.openUsersCreditBalance();
    await this.findCustomer();
    await this.submitCredits(-net);
  }

  /**
   * Находит в ответе отчёта свою транзакцию: изменение баланса на заданное количество, сохранённое
   * в окне времени из Preconditions (с запасом на расхождение часов).
   * @param records Транзакции отчёта.
   * @param credits Количество кредитов транзакции.
   * @returns Последняя подходящая транзакция или undefined.
   */
  findOwnRecord(records: ReportRecord[], credits: number): ReportRecord | undefined {
    const saved = this.adjustments.find((item) => item.credits === credits);
    if (!saved) return undefined;
    return records.find((record) => {
      const time = Date.parse(record.date);
      return (
        record.balanceChange === credits &&
        time >= saved.startedAt - data.clockSkewMs &&
        time <= saved.savedAt + data.clockSkewMs
      );
    });
  }

  /**
   * Форматирует время транзакции так, как его показывает страница (часовой пояс браузера).
   * @param iso Время транзакции в UTC (ISO).
   * @returns Строка вида "12/04/2026 10:32 PM".
   */
  async formatDateTime(iso: string): Promise<string> {
    return this.page.evaluate((value) => {
      const date = new Date(value);
      const [month, day, minutes] = [date.getMonth() + 1, date.getDate(), date.getMinutes()].map(
        (part) => String(part).padStart(2, '0'),
      );
      const hours = date.getHours() % 12 || 12;
      const meridiem = date.getHours() < 12 ? 'AM' : 'PM';
      return `${month}/${day}/${date.getFullYear()} ${hours}:${minutes} ${meridiem}`;
    }, iso);
  }

  /**
   * Строит ожидаемый период по умолчанию: неделя, заканчивающаяся текущей датой.
   * @returns Текст поля периода и значение "Date range" раздела "REPORT SUMMARY".
   */
  buildDefaultPeriod(): { field: string; dateRange: string } {
    const end = new Date();
    const start = new Date(end);
    start.setDate(end.getDate() - data.defaultPeriodDays);
    /**
     * Форматирует дату как "Nov 27" или "Nov 27, 2026".
     * @param date Дата.
     * @param withYear Добавлять ли год.
     * @returns Дата в формате страницы.
     */
    const formatDay = (date: Date, withYear: boolean) =>
      date.toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        ...(withYear ? { year: 'numeric' } : {}),
      });
    const sameYear = start.getFullYear() === end.getFullYear();
    return {
      field: `${formatDay(start, !sameYear)} — ${formatDay(end, true)}`,
      dateRange: `${formatDay(start, true)} — ${formatDay(end, true)}`,
    };
  }

  /**
   * Читает тексты ячеек строк транзакций: "Date/Time | Transaction Type | Transaction Details | Balance Change".
   * @returns Строки списка транзакций.
   */
  async readTransactionRows(): Promise<string[]> {
    await this.waitFor(this.transactionRows.first());
    return test.step(`Прочитать строки транзакций [локатор=${this.transactionRows}]`, async () => {
      const rows = await this.transactionRows.all();
      return Promise.all(
        rows.map(async (row) =>
          (await row.locator('app-table-body-cell').allInnerTexts())
            .map((text) => text.trim())
            .join(' | '),
        ),
      );
    });
  }

  /**
   * Сценарий AA-901247-001: "Balance history report" в строке кастомера открывает страницу
   * "AAT-CUST2 Customer balance history" с периодом по умолчанию, разделом "REPORT SUMMARY"
   * и транзакциями периода, среди которых начисление 1 и списание 1 кредита из Preconditions (1.1).
   * @param fixtures Подготовленная строка кастомера и текст ожидаемого результата.
   */
  static async checkCustomerBalanceHistory({
    adminCustomerBalanceHistoryPage: admin,
    expectedResult,
  }: AdminCustomerBalanceHistoryFixtures): Promise<void> {
    // Шаг 1: в строке кастомера нажать "Balance history report".
    const report = admin.waitForResponse(
      admin.page,
      (response: Response) =>
        response.request().method() === 'GET' &&
        data.api.report.test(new URL(response.url()).pathname),
    );
    await admin.click(admin.findRowButton(data.texts.balanceHistoryReport));
    const { records } = (await (await report).json()) as { records: ReportRecord[] };
    const added = admin.findOwnRecord(records, data.credits.add);
    const removed = admin.findOwnRecord(records, data.credits.remove);
    const { type, added: addedRow, adjusted: adjustedRow } = data.transactions;
    const expectedRows = [
      `${added ? await admin.formatDateTime(added.date) : 'нет транзакции +1'} | ${type} | ${addedRow.details} | ${addedRow.change}`,
      `${removed ? await admin.formatDateTime(removed.date) : 'нет транзакции -1'} | ${type} | ${adjustedRow.details} | ${adjustedRow.change}`,
    ];
    await admin.waitFor(admin.pageHeader);
    await admin.waitFor(admin.reportSummaryTitle);
    const rows = await admin.readTransactionRows();
    const period = admin.buildDefaultPeriod();
    const actual = {
      header: (await admin.pageHeader.innerText()).trim(),
      period: (await admin.periodField.innerText()).trim(),
      reportSummary: (await admin.reportSummaryTitle.innerText()).trim(),
      dateRange: (await admin.dateRangeValue.innerText()).trim(),
      ownTransactions: expectedRows.filter((row) => rows.includes(row)),
    };
    // 1.1: страница "AAT-CUST2 Customer balance history" с периодом, "REPORT SUMMARY" и транзакциями +1 и -1.
    await admin.checkDeepEqual(
      actual,
      {
        header: data.pageHeader,
        period: period.field,
        reportSummary: data.texts.reportSummary,
        dateRange: period.dateRange,
        ownTransactions: expectedRows,
      },
      '1.1 Страница "AAT-CUST2 Customer balance history" с периодом по умолчанию, "REPORT SUMMARY" ' +
        'и транзакциями кастомера, включая начисление 1 и списание 1 кредита',
      expectedResult,
    );
  }
}
