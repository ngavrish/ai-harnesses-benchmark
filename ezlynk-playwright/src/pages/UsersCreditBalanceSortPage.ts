import { test, type Locator, type Page, type Response } from '@playwright/test';
import { USERS_CREDIT_BALANCE_SORT as data } from '../testdata/usersCreditBalanceSort.js';
import { WebPageObject } from './WebPageObject.js';

type UsersCreditBalanceSortFixtures = Parameters<
  Parameters<typeof import('../testdata/usersCreditBalanceSortFixtures.js').test>[2]
>[0];

/** Столбец таблицы: ключ, подпись заголовка, значение sortBy и номер ячейки. */
type SortColumn = (typeof data.columns)[keyof typeof data.columns];

/** Результат шага сортировки: направление из запроса и значения столбца в порядке строк. */
type SortResult = { direction: string; values: string[] };

/** Строка ответа FindCustomers. */
type CustomerRecord = { name: string | null; email: string };

/**
 * Раздел "Users Credit Balance" администратора AA (AA-901245-001): сортировка таблицы кастомеров
 * по "Name" и "Email".
 */
export class UsersCreditBalanceSortPage extends WebPageObject {
  /** Вход выполнен: Cleanup возвращает сортировку только после входа. */
  loggedIn = false;

  /**
   * Связывает страницу раздела с браузерной страницей администратора.
   * @param page Браузерная страница администратора.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит поле "Search by name, email".
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('app-table-filter-search').getByPlaceholder(data.texts.search);
  }

  /**
   * Находит строки таблицы кастомеров.
   * @returns Локатор строк.
   */
  get customerRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит заголовок столбца по точной подписи.
   * @param column Столбец.
   * @returns Локатор подписи заголовка.
   */
  getColumnHeader(column: SortColumn): Locator {
    return this.page
      .locator('app-table-header-cell .cell-name')
      .filter({ hasText: new RegExp(`^\\s*${column.title}\\s*$`) });
  }

  /**
   * Проверяет, что ответ — список кастомеров по фразе поиска кейса.
   * @param response HTTP-ответ.
   * @returns true для GET FindCustomers с фразой кейса.
   */
  isCaseList(response: Response): boolean {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      data.listRequest.test(url.pathname) &&
      url.searchParams.get(data.params.phrase) === data.searchPhrase
    );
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
    this.loggedIn = true;
  }

  /** Открывает раздел "Users Credit Balance" по адресу: в свёрнутом боковом меню пункт скрыт. */
  async openUsersCreditBalance(): Promise<void> {
    const url = new URL(data.routes.usersCreditBalance, data.readEnv('WEB_BASE_URL')).toString();
    await test.step(`Открыть раздел "Users Credit Balance" [путь=${data.routes.usersCreditBalance}]`, async () => {
      await this.page.goto(url, { timeout: data.pageLoadTimeoutMs });
    });
    await this.waitFor(this.searchInput);
  }

  /**
   * Дожидается задержки после отрисовки элемента: раньше приложение игнорирует нажатия.
   * @param target Элемент для нажатия.
   */
  async waitForRenderedClickDelay(target: Locator): Promise<void> {
    await this.waitFor(target);
    await test.step(`Дождаться задержки после отрисовки [мс=${data.buttonClickDelayMs}]`, async () => {
      const renderedAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        renderedAt + data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Дожидается, пока Email строк DOM совпадут по порядку с ответом списка.
   * @param response Ответ FindCustomers.
   */
  async waitForRenderedRows(response: Response): Promise<void> {
    const { records } = (await response.json()) as { records: CustomerRecord[] };
    const emails = records.map((record) => record.email.trim().toLowerCase()).join('|');
    await test.step(`Дождаться отрисовки строк ответа [строк=${records.length}]`, async () => {
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body-row')]
            .map((row) =>
              (row.querySelectorAll('app-table-body-cell')[1]?.textContent ?? '')
                .trim()
                .toLowerCase(),
            )
            .join('|') === expected,
        emails,
        { timeout: data.pageLoadTimeoutMs },
      );
    });
  }

  /**
   * Preconditions: вход администратором, раздел "Users Credit Balance", поиск по фразе кейса — в таблице
   * несколько кастомеров с различающимися именами и Email; сортировка — "Name" по возрастанию.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openUsersCreditBalance();
    const list = this.waitForResponse(this.page, (r: Response) => this.isCaseList(r));
    await this.fill(this.searchInput, data.searchPhrase);
    const response = await list;
    await this.waitForRenderedRows(response);
    await this.restoreInitialSort();
    for (const column of Object.values(data.columns)) {
      const values = await this.readColumnValues(column);
      if (new Set(values).size < data.minRows)
        throw new Error(
          `Подготовка: по фразе ${data.searchPhrase} нет ${data.minRows} кастомеров с разными "${column.title}"`,
        );
    }
  }

  /**
   * Читает значения столбца в порядке строк DOM.
   * @param column Столбец.
   * @returns Значения ячеек.
   */
  readColumnValues(column: SortColumn): Promise<string[]> {
    return test.step(`Прочитать значения столбца [столбец=${column.title}]`, () =>
      this.customerRows.evaluateAll(
        (rows, index) =>
          rows.map((row) =>
            (row.querySelectorAll('app-table-body-cell')[index]?.textContent ?? '').trim(),
          ),
        column.cellIndex,
      ));
  }

  /**
   * Нажимает заголовок столбца, дожидается ответа списка и отрисовки строк.
   * @param column Столбец.
   * @returns Направление сортировки из запроса и значения столбца в порядке строк.
   */
  async clickColumnHeader(column: SortColumn): Promise<SortResult> {
    await this.waitForRenderedClickDelay(this.getColumnHeader(column));
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isCaseList(r) &&
        new URL(r.url()).searchParams.get(data.params.sortBy) === column.sortBy,
    );
    await this.click(this.getColumnHeader(column));
    const response = await list;
    await this.waitForRenderedRows(response);
    return {
      direction: new URL(response.url()).searchParams.get(data.params.sortDir) ?? '',
      values: await this.readColumnValues(column),
    };
  }

  /**
   * Строит ожидаемый порядок: значения строк, отсортированные в направлении шага (без учёта регистра).
   * @param actual Результат шага.
   * @returns Направление и значения в ожидаемом порядке.
   */
  buildExpectedOrder(actual: SortResult): SortResult {
    const asc = [...actual.values].sort((a, b) => {
      const [left, right] = [a.toLowerCase(), b.toLowerCase()];
      return left < right ? -1 : left > right ? 1 : 0;
    });
    return {
      direction: actual.direction,
      values: actual.direction === data.directions.desc ? asc.reverse() : asc,
    };
  }

  /**
   * Шаг кейса: нажимает заголовок столбца и проверяет порядок строк в выбранном направлении.
   * @param column Столбец.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkColumnSort(column: SortColumn, expectedResult: string): Promise<void> {
    const actual = await this.clickColumnHeader(column);
    await this.checkDeepEqual(
      actual,
      this.buildExpectedOrder(actual),
      `Порядок строк по "${column.title}" в направлении ${actual.direction}`,
      expectedResult,
    );
  }

  /** Возвращает исходную сортировку "Name" по возрастанию (по адресу страницы). */
  async restoreInitialSort(): Promise<void> {
    for (let click = 0; click < 2; click++) {
      const params = new URL(this.page.url()).searchParams;
      if (
        params.get(data.params.sortBy) === data.initialSort.sortBy &&
        params.get(data.params.sortDir) === data.initialSort.sortDir
      )
        return;
      await this.clickColumnHeader(data.columns.name);
    }
  }

  /** Cleanup: возвращает сортировку "Name" по возрастанию, если таблица показана. */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (await this.customerRows.first().isVisible()) await this.restoreInitialSort();
  }

  /**
   * Сценарий AA-901245-001: сортировка "Users Credit Balance" по "Name" и "Email"
   * (по одному нажатию заголовка на шаг).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 2.1.
   */
  static async checkUsersCreditBalanceSort({
    usersCreditBalanceSortPage: balance,
    expectedResult,
  }: UsersCreditBalanceSortFixtures): Promise<void> {
    // Шаг 1: заголовок "Name".
    await balance.checkColumnSort(data.columns.name, data.expected.nameSort);
    // Шаг 2: заголовок "Email".
    await balance.checkColumnSort(data.columns.email, expectedResult);
  }
}
