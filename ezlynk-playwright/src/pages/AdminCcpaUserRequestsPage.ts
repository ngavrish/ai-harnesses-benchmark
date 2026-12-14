import { test, type Locator, type Page } from '@playwright/test';
import { z } from 'zod';
import { ADMIN_CCPA_MENU } from '../testdata/adminCcpaMenu.js';
import { ADMIN_CCPA_USER_REQUESTS as data } from '../testdata/adminCcpaUserRequests.js';
import { AdminCcpaMenuPage } from './AdminCcpaMenuPage.js';

type AdminCcpaUserRequestsFixtures = Parameters<
  Parameters<typeof import('../testdata/adminCcpaUserRequestsFixtures.js').test>[2]
>[0];

/** Ответ GET /api/admin/ccpa: общее число заявок. */
const CCPA_LIST_SCHEMA = z.object({ countTotal: z.number().int() });

const ROW_SELECTOR = 'app-ccpa-request app-table-body-row';

/** Ячейки "Name" и "Email" строки таблицы заявок. */
type RequestRow = { name: string; email: string };

/** Таблица заявок "Do Not Sell My Personal Info" администратора: заявки одного пользователя. */
export class AdminCcpaUserRequestsPage extends AdminCcpaMenuPage {
  private readonly email: string;
  private totalRequests = 0;

  /**
   * Связывает страницу кейса с браузерной страницей администратора и задаёт Email пользователя user_1.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста для уникального Email.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.email = data.createEmail(repeatIndex);
  }

  /**
   * Находит строки таблицы заявок.
   * @returns Локатор строк.
   */
  get requestRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Отправляет форму "Do Not Sell My Personal Information" от имени user_1 в новом контексте браузера
   * (после отправки страница формы в том же контексте показывает только подтверждение).
   * @param attempt Номер отправки.
   */
  async submitUserRequest(attempt: number): Promise<void> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Браузер теста недоступен');
    const context = await browser.newContext();
    try {
      const form = await context.newPage();
      const formUrl = new URL(data.routes.ccpaForm, ADMIN_CCPA_MENU.credentials.baseUrl).href;
      await test.step(`Открыть форму CCPA [путь=${data.routes.ccpaForm}, отправка=${attempt}]`, async () => {
        await form.goto(formUrl, { timeout: data.formTimeoutMs });
      });
      const nameInput = form.locator('app-ccpa-request input[name="name"]');
      await this.waitFor(nameInput);
      await this.fill(nameInput, data.userName);
      await this.fill(form.locator('app-ccpa-request input[name="email"]'), this.email, {
        sensitive: true,
      });
      const submitted = this.waitForResponse(
        form,
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === data.api.ccpaSubmit,
      );
      await this.click(
        form.locator('app-ccpa-request app-button').filter({ hasText: data.submitButton }),
      );
      const status = (await submitted).status();
      await test.step(`Проверить отправку заявки [отправка=${attempt}, статус=${status}]`, () => {
        if (status !== 200)
          throw new Error(`Preconditions не выполнены: отправка ${attempt} вернула ${status}`);
      });
      await this.waitFor(form.locator('app-ccpa-request-completed'));
    } finally {
      await context.close();
    }
  }

  /**
   * Выполняет Preconditions: user_1 трижды отправляет форму, администратор входит
   * и открывает страницу заявок "Do Not Sell My Personal Info".
   */
  override async prepareCase(): Promise<void> {
    for (let attempt = 1; attempt <= data.requestsCount; attempt += 1)
      await this.submitUserRequest(attempt);
    await this.logIn();
    const route = ADMIN_CCPA_MENU.routes.ccpaRequests;
    const firstPage = this.page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === data.api.ccpaList &&
        url.searchParams.get('skip') === '0'
      );
    });
    await test.step(`Открыть страницу заявок CCPA [путь=${route}]`, async () => {
      await this.page.goto(new URL(route, ADMIN_CCPA_MENU.credentials.baseUrl).href, {
        timeout: ADMIN_CCPA_MENU.loginTimeoutMs,
      });
    });
    this.totalRequests =
      await test.step(`Дождаться списка заявок [путь=${data.api.ccpaList}]`, async () => {
        const response = await firstPage;
        if (!response.ok()) throw new Error(`Список заявок не загрузился: ${response.status()}`);
        return CCPA_LIST_SCHEMA.parse(await response.json()).countTotal;
      });
    await this.waitFor(this.requestRows.first());
    await this.waitFor(this.globalLoading, 'detached');
  }

  /**
   * Прокручивает список, пока бесконечная прокрутка не подгрузит все заявки.
   */
  async loadAllRows(): Promise<void> {
    const total = this.totalRequests;
    let stalled = 0;
    for (
      let loaded = await this.requestRows.count();
      loaded < total;
      loaded = await this.requestRows.count()
    ) {
      // Подгрузка срабатывает на событие прокрутки; прокрутка во время загрузки предыдущей
      // страницы теряется, поэтому ждём роста числа строк, а не ответа с конкретным skip.
      const grew =
        await test.step(`Прокрутить список заявок [загружено=${loaded}, всего=${total}]`, async () => {
          await this.requestRows.last().scrollIntoViewIfNeeded();
          // Колесо прокручивает элемент под курсором — ставим курсор на таблицу.
          await this.requestRows.last().hover();
          await this.page.mouse.wheel(0, data.scrollStepPx);
          return this.page
            .waitForFunction(
              ({ selector, count }) => document.querySelectorAll(selector).length > count,
              { selector: ROW_SELECTOR, count: loaded },
              { timeout: data.pageLoadTimeoutMs },
            )
            .then(
              () => true,
              () => false,
            );
        });
      stalled = grew ? 0 : stalled + 1;
      if (stalled >= data.scrollAttempts)
        throw new Error(
          `Бесконечная прокрутка не подгрузила заявки: загружено ${loaded} из ${total} после ${stalled} прокруток`,
        );
    }
  }

  /**
   * Шаг 1: подгружает все заявки таблицы и находит строки с Email пользователя user_1.
   * @returns Ячейки "Name" и "Email" найденных строк.
   */
  async findUserRows(): Promise<RequestRow[]> {
    await this.loadAllRows();
    const rows =
      await test.step(`Прочитать строки таблицы заявок [всего=${this.totalRequests}]`, async () =>
        this.requestRows.evaluateAll(
          (elements, cells) =>
            elements.map((row) => {
              // Длинный текст ячейки обрезается многоточием, полное значение — в атрибуте title.
              const texts = [...row.querySelectorAll('app-table-body-cell')].map(
                (cell) =>
                  cell.querySelector('[title]')?.getAttribute('title')?.trim() ||
                  (cell as HTMLElement).innerText.trim(),
              );
              return { name: texts[cells.name] ?? '', email: texts[cells.email] ?? '' };
            }),
          data.cells,
        ));
    return rows.filter((row) => row.email === this.email);
  }

  /**
   * Проверяет, что в таблице ровно 3 строки user_1 с его Name.
   * @param rows Строки таблицы с Email пользователя user_1.
   * @param expectedResult Текст пункта ожидаемого результата 1.1.
   */
  async checkUserRows(rows: RequestRow[], expectedResult: string): Promise<void> {
    await this.checkDeepEqual(
      rows.map((row) => row.name),
      Array.from({ length: data.requestsCount }, () => data.userName),
      'Строки заявок пользователя user_1',
      expectedResult,
    );
  }

  /**
   * Сценарий AA-901265-001: заявки user_1 в таблице администратора.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkUserRequestsRows({
    adminCcpaUserRequestsPage: page,
    expectedResult,
  }: AdminCcpaUserRequestsFixtures): Promise<void> {
    const rows = await page.findUserRows();
    await page.checkUserRows(rows, expectedResult);
  }
}
