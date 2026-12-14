import { test, type Locator, type Page, type Response } from '@playwright/test';
import { USERS_CREDIT_BALANCE_SEARCH as data } from '../testdata/usersCreditBalanceSearch.js';
import { WebPageObject } from './WebPageObject.w5.js';

type UsersCreditBalanceSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/usersCreditBalanceSearchFixtures.js').test>[2]
>[0];

/** Строка таблицы кастомеров: Name и Email. */
type CustomerRow = { name: string; email: string };

/** Строка ответа FindCustomers. */
type CustomerRecord = { name: string | null; email: string };

/** Результат поиска для проверки 1.1. */
type SearchCheck = { firstShown: boolean; rowsWithoutName: string[]; otherShown: boolean };

/**
 * Раздел "Users Credit Balance" администратора AA (AA-901244-001): поиск кастомеров по имени или Email.
 */
export class UsersCreditBalanceSearchPage extends WebPageObject {
  /** Вход выполнен: Cleanup очищает поиск только после входа. */
  loggedIn = false;

  /** Полное имя кастомера из первой строки (записывается в Preconditions). */
  firstRow: CustomerRow = { name: '', email: '' };

  /** Кастомер из строки, имя которой не содержит записанное имя (записывается в Preconditions). */
  otherRow: CustomerRow = { name: '', email: '' };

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
   * Находит кнопку "×" очистки поиска.
   * @returns Локатор кнопки.
   */
  get clearSearchButton(): Locator {
    return this.page.locator('app-table-filter-search img.close-icon');
  }

  /**
   * Находит строки таблицы кастомеров.
   * @returns Локатор строк.
   */
  get customerRows(): Locator {
    return this.page.locator('app-table-body-row');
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
        ({ expected, cell }) =>
          [...document.querySelectorAll('app-table-body-row')]
            .map((row) =>
              (row.querySelectorAll('app-table-body-cell')[cell]?.textContent ?? '')
                .trim()
                .toLowerCase(),
            )
            .join('|') === expected,
        { expected: emails, cell: data.cells.email },
        { timeout: data.pageLoadTimeoutMs },
      );
    });
  }

  /**
   * Вводит фразу в "Search by name, email" и дожидается ответа списка и отрисовки строк.
   * @param phrase Фраза поиска.
   */
  async fillSearchAndWaitRows(phrase: string): Promise<void> {
    const list = this.waitForResponse(this.page, (r: Response) => {
      const url = new URL(r.url());
      return (
        r.request().method() === 'GET' &&
        data.listRequest.test(url.pathname) &&
        url.searchParams.get(data.params.phrase) === phrase
      );
    });
    await this.fill(this.searchInput, phrase);
    await this.waitForRenderedRows(await list);
  }

  /**
   * Читает Name и Email строк таблицы в порядке DOM.
   * @returns Строки таблицы.
   */
  readCustomerRows(): Promise<CustomerRow[]> {
    return test.step(`Прочитать строки таблицы [столбцы=${'Name, Email'}]`, () =>
      this.customerRows.evaluateAll(
        (rows, cells) =>
          rows.map((row) => {
            const values = row.querySelectorAll('app-table-body-cell');
            return {
              name: (values[cells.name]?.textContent ?? '').trim(),
              email: (values[cells.email]?.textContent ?? '').trim(),
            };
          }),
        data.cells,
      ));
  }

  /**
   * Проверяет, содержит ли текст подстроку без учёта регистра.
   * @param text Текст.
   * @param part Подстрока.
   * @returns true, если содержит.
   */
  static hasText(text: string, part: string): boolean {
    return text.toLowerCase().includes(part.toLowerCase());
  }

  /**
   * Preconditions: вход администратором, раздел "Users Credit Balance", вывод строк подготовительным поиском,
   * запись полного имени первой строки и имени/Email строки, имя которой его не содержит.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openUsersCreditBalance();
    await this.fillSearchAndWaitRows(data.preparePhrase);
    const rows = await this.readCustomerRows();
    const [first] = rows;
    const other = rows.find(
      (row) => first && !UsersCreditBalanceSearchPage.hasText(row.name, first.name),
    );
    if (!first?.name || !other)
      throw new Error(
        `Подготовка: по фразе ${data.preparePhrase} нет первой строки и строки с другим именем`,
      );
    this.firstRow = first;
    this.otherRow = other;
  }

  /**
   * Шаг 1: вводит записанное имя в поиск и проверяет 1.1.
   * @param expectedResult Текст пункта Expected results 1.1.
   */
  async checkSearchByName(expectedResult: string): Promise<void> {
    const name = this.firstRow.name;
    await this.fillSearchAndWaitRows(name);
    const rows = await this.readCustomerRows();
    const actual: SearchCheck = {
      firstShown: rows.some((row) => row.email === this.firstRow.email),
      rowsWithoutName: rows
        .filter(
          (row) =>
            !UsersCreditBalanceSearchPage.hasText(row.name, name) &&
            !UsersCreditBalanceSearchPage.hasText(row.email, name),
        )
        .map((row) => row.email),
      otherShown: rows.some((row) => row.email === this.otherRow.email),
    };
    const expected: SearchCheck = { firstShown: true, rowsWithoutName: [], otherShown: false };
    await this.checkDeepEqual(
      actual,
      expected,
      `1.1 Строки поиска по имени "${name}" без записи "${this.otherRow.name}"`,
      expectedResult,
    );
  }

  /** Cleanup: очищает поле поиска кнопкой "×". */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (!(await this.clearSearchButton.isVisible())) return;
    await this.waitForRenderedClickDelay(this.clearSearchButton);
    await this.click(this.clearSearchButton);
    await test.step(`Дождаться очистки поля поиска [поле=${data.texts.search}]`, async () => {
      await this.page.waitForFunction(
        (placeholder) =>
          (document.querySelector(`input[placeholder="${placeholder}"]`) as HTMLInputElement | null)
            ?.value === '',
        data.texts.search,
        { timeout: data.pageLoadTimeoutMs },
      );
    });
  }

  /**
   * Сценарий AA-901244-001: поиск по полному имени кастомера из первой строки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkUsersCreditBalanceSearch({
    usersCreditBalanceSearchPage: balance,
    expectedResult,
  }: UsersCreditBalanceSearchFixtures): Promise<void> {
    // Шаг 1: ввести записанное имя в "Search by name, email".
    await balance.checkSearchByName(expectedResult);
  }
}
