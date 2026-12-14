import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import {
  SUPPORT_PERSONNEL_SORT as data,
  type SortColumnKey,
  type SupportInvitee,
  type SupportKey,
} from '../testdata/supportPersonnelSort.js';
import { AdminEmployeeFirmwareStartPage } from './AdminEmployeeFirmwareStartPage.js';

type SupportPersonnelSortFixtures = Parameters<
  Parameters<typeof import('../testdata/supportPersonnelSortFixtures.js').test>[2]
>[0];

/** Столбец списка: ключ, подпись заголовка и значение sortBy. */
type SortColumn = { key: SortColumnKey; title: string; sortBy: string };

/** Строка списка в DOM: Email и видимый статус. */
type RowText = { email: string; status: string };

/** Результат шага сортировки: направление из запроса и порядок строк кейса. */
type SortResult = { direction: string; order: string[] };

/**
 * Один сотрудник поддержки кейса: приглашение и строка в "Manage Support Personnel" администратора,
 * письмо-приглашение по IMAP и приём приглашения (в отдельном профиле браузера).
 */
class CaseSupportEmployee extends AdminEmployeeFirmwareStartPage {
  /** Email сотрудника поддержки кейса с меткой прогона. */
  override readonly employeeEmail: string;

  /**
   * Связывает сотрудника кейса со страницей браузера.
   * @param page Браузерная страница (администратора либо отдельного профиля для приёма приглашения).
   * @param baseUrl Адрес AA web стенда.
   * @param invitee Данные сотрудника кейса.
   */
  constructor(
    page: Page,
    baseUrl: string,
    readonly invitee: SupportInvitee,
  ) {
    super(page, baseUrl);
    this.employeeEmail = invitee.email;
  }

  /**
   * Находит список "Status" в строке сотрудника кейса.
   * @returns Локатор списка.
   */
  get statusDropdown(): Locator {
    // В строке два списка: "Status" (первый) и "Type" (с классом app-dropdown).
    return this.employeeRow.locator('app-dropdown:not(.app-dropdown)');
  }

  /**
   * Находит кнопку "Delete" открытого окна "Delete this employee?" (окно — не app-modal).
   * @returns Локатор кнопки.
   */
  override get deleteConfirmButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: /^\s*Delete\s*$/ });
  }

  /**
   * Находит пункт списка "Status" в строке сотрудника кейса.
   * @param status Текст пункта.
   * @returns Локатор пункта.
   */
  getStatusOption(status: string): Locator {
    return this.statusDropdown
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${status}\\s*$`) });
  }

  /** Администратор приглашает сотрудника кейса кнопкой "Invite support personnel" с доступом "Full". */
  async sendSupportInvite(): Promise<void> {
    await this.waitForRenderedClickDelay(this.inviteButton);
    await this.click(this.inviteButton);
    await this.fill(this.inviteEmailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.inviteEmailInput, this.employeeEmail);
    await this.click(this.fullAccessRadio);
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.inviteRequest),
    );
    await this.click(this.sendInvitationButton);
    const invited = await response;
    if (!invited.ok())
      throw new Error(
        `Подготовка: приглашение сотрудника ${this.invitee.key} отклонено: HTTP ${invited.status()}`,
      );
    await this.waitFor(this.inviteEmailInput, 'hidden');
  }

  /**
   * Открывает ссылку письма-приглашения без сессии, вводит имя сотрудника кейса и пароль TEST_PASSWORD,
   * нажимает "Proceed" и принимает юридические документы до сообщения об успешной регистрации.
   * @param url Адрес ссылки письма-приглашения.
   */
  override async confirmInvite(url: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(url);
    await this.waitFor(this.acceptPasswordInput);
    await this.fill(this.acceptNameInput, this.invitee.name);
    await this.fill(this.acceptPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.acceptConfirmPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    for (let document = 1; document <= 4; document++) {
      await this.waitFor(this.completedMessage.or(this.renderedLegalDocumentFrame).first());
      if (await this.completedMessage.isVisible()) break;
      await this.confirmLegalDocument();
    }
    await this.waitFor(this.completedMessage);
  }

  /**
   * Выбирает значение в списке "Status" строки сотрудника кейса и дожидается сохранения статуса.
   * @param status Текст пункта списка.
   */
  async selectStatus(status: string): Promise<void> {
    await this.waitForRenderedClickDelay(this.statusDropdown);
    await this.click(this.statusDropdown);
    await this.waitFor(this.getStatusOption(status));
    const saved = this.waitForResponse(
      this.page,
      (r: Response) =>
        data.statusRequest.pathPattern.test(new URL(r.url()).pathname) &&
        r.request().method() === data.statusRequest.method,
    );
    await this.click(this.getStatusOption(status));
    await this.checkEqual(
      (await saved).ok(),
      true,
      `Успешность ${data.statusRequest.method} статуса сотрудника ${this.invitee.key}`,
    );
  }

  /**
   * Проверяет запросом списка (с неактивными), есть ли сотрудник кейса в "Manage Support Personnel".
   * @returns true, если строка сотрудника есть.
   */
  async hasOwnRow(): Promise<boolean> {
    return test.step(`Прочитать строку сотрудника кейса [сотрудник=${this.invitee.key}]`, async () => {
      const url = new URL(data.employeeListRequest.path, this.baseUrl);
      url.searchParams.set('skip', '0');
      url.searchParams.set('take', '15');
      url.searchParams.set('showNotActive', 'true');
      url.searchParams.set(data.params.query, this.employeeEmail);
      const response = await this.page.request.get(url.href);
      if (!response.ok())
        throw new Error(`GET ${data.employeeListRequest.path}: HTTP ${response.status()}`);
      return this.collectEmployeeRows(await response.json()).some(
        (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
      );
    });
  }

  /** Удаляет строку сотрудника кейса (3dot → "Delete employee" → "Delete"), если она есть в списке. */
  async deleteOwnRow(): Promise<void> {
    if (!(await this.hasOwnRow())) return;
    await this.deleteEmployee();
    await this.waitFor(this.employeeRow, 'detached');
  }
}

/**
 * Страница "Manage Support Personnel" администратора AA для кейса AA-901197-001.
 * Preconditions приглашают трёх сотрудников поддержки кейса, принимают приглашения по письмам
 * (e2, e3, e1), переводят e2 в "Not active", устанавливают "Show not active" и фильтруют список поиском
 * по своей метке. Сценарий нажимает заголовки "Employee's Name", "Email", "Status", "Registered".
 * Cleanup возвращает сортировку "Employee's Name" по возрастанию, удаляет своих сотрудников и письма,
 * очищает поиск и снимает "Show not active".
 */
export class SupportPersonnelSortPage extends AdminEmployeeFirmwareStartPage {
  /** Сотрудники поддержки кейса по ключам (строки на странице администратора). */
  readonly employees: Record<SupportKey, CaseSupportEmployee>;

  /** Текст поиска, находящий только сотрудников кейса. */
  readonly searchQuery: string;

  /** Выполнен ли вход администратором (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /**
   * Связывает страницу кейса со страницей администратора, браузером и номером повтора.
   * @param page Браузерная страница администратора.
   * @param browser Браузер для отдельного профиля, в котором сотрудники принимают приглашения.
   * @param attempt Номер повтора теста.
   */
  constructor(
    page: Page,
    private readonly browser: Browser,
    attempt: number,
  ) {
    super(page, data.readEnv('WEB_BASE_URL'));
    this.employees = Object.fromEntries(
      data
        .buildInvitees(attempt)
        .map((invitee) => [invitee.key, new CaseSupportEmployee(page, this.baseUrl, invitee)]),
    ) as Record<SupportKey, CaseSupportEmployee>;
    this.searchQuery = data.buildSearchQuery(attempt);
  }

  /**
   * Находит поле чекбокса "Show not active".
   * @returns Локатор поля.
   */
  get showNotActiveCheckbox(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter input[type="checkbox"]');
  }

  /**
   * Находит подпись чекбокса "Show not active" (по ней выполняется клик).
   * @returns Локатор подписи.
   */
  get showNotActiveLabel(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter label');
  }

  /**
   * Находит строки списка сотрудников.
   * @returns Локатор строк.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит заголовок столбца списка сотрудников.
   * @param column Столбец.
   * @returns Локатор подписи заголовка.
   */
  getColumnHeader(column: SortColumn): Locator {
    return this.page
      .locator('app-table-header-cell .cell-name')
      .filter({ hasText: new RegExp(`^\\s*${column.title}\\s*$`) });
  }

  /**
   * Проверяет, что ответ — список сотрудников с поиском кейса.
   * @param response Ответ стенда.
   * @returns true для GET /api/admin/adminEmployee/list с query кейса.
   */
  isCaseList(response: Response): boolean {
    return (
      this.isRequest(response, data.employeeListRequest) &&
      new URL(response.url()).searchParams.get(data.params.query) === this.searchQuery
    );
  }

  /**
   * Preconditions: администратор на "Manage Support Personnel"; сотрудники кейса приглашены и приняли
   * приглашения в порядке e2, e3, e1; e2 — "Not active"; "Show not active" установлен; список отфильтрован
   * по метке кейса; сортировка — "Employee's Name" по возрастанию.
   */
  async prepareCase(): Promise<void> {
    const code = await this.submitLogin(
      data.readEnv('ADMIN_EMAIL'),
      data.readEnv('ADMIN_PASSWORD'),
    );
    if (code !== 'OK') throw new Error(`Подготовка: вход администратора, код ${code}`);
    this.loggedIn = true;
    await this.openSupportPersonnel();
    for (const employee of Object.values(this.employees)) await employee.sendSupportInvite();
    for (const key of data.registrationOrder) await this.registerEmployee(this.employees[key]);
    await this.openCaseList();
    for (const employee of Object.values(this.employees))
      if (employee.invitee.status !== data.statuses.active)
        await employee.selectStatus(employee.invitee.status);
    await this.checkElementCount(this.employeeRows, Object.keys(this.employees).length);
    await this.restoreInitialSort();
  }

  /** Открывает "Manage Support Personnel" и дожидается загрузки списка. */
  async openSupportPersonnel(): Promise<void> {
    const listLoaded = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.openRoute(data.routes.employeeList);
    await listLoaded;
    await this.waitFor(this.globalLoading, 'detached');
  }

  /**
   * Сотрудник кейса принимает приглашение по ссылке из письма в отдельном профиле браузера
   * (сессия администратора сохраняется).
   * @param employee Сотрудник кейса.
   */
  async registerEmployee(employee: CaseSupportEmployee): Promise<void> {
    const url = employee.readInviteUrl(await employee.waitForInviteMail());
    const context = await this.browser.newContext();
    try {
      const account = new CaseSupportEmployee(
        await context.newPage(),
        this.baseUrl,
        employee.invitee,
      );
      await account.confirmInvite(url);
    } finally {
      await context.close();
    }
  }

  /** Устанавливает "Show not active" и фильтрует список поиском по метке кейса. */
  async openCaseList(): Promise<void> {
    await this.setShowNotActive(true);
    await this.waitFor(this.employeeSearchInput);
    if ((await this.employeeSearchInput.inputValue()) === this.searchQuery) return;
    const list = this.waitForResponse(this.page, (r: Response) => this.isCaseList(r));
    await this.fill(this.employeeSearchInput, this.searchQuery);
    await list;
  }

  /**
   * Устанавливает или снимает чекбокс "Show not active" и дожидается обновлённого списка.
   * @param checked Нужное состояние чекбокса.
   */
  async setShowNotActive(checked: boolean): Promise<void> {
    await this.waitFor(this.showNotActiveLabel);
    if ((await this.showNotActiveCheckbox.isChecked()) === checked) return;
    const list = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.click(this.showNotActiveLabel);
    await list;
    await this.checkCheckbox(this.showNotActiveCheckbox, { not: !checked });
  }

  /**
   * Читает Email и видимый статус строк списка в порядке отображения.
   * @returns Строки списка.
   */
  readRows(): Promise<RowText[]> {
    return this.employeeRows.evaluateAll((rows) =>
      rows.map((row) => ({
        email: (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase(),
        status: (row.querySelector('app-dropdown-match .content')?.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
      })),
    );
  }

  /**
   * Дожидается, пока Email строк DOM совпадут по порядку с ответом списка, и читает строки.
   * @param expectedEmails Email строк из ответа списка.
   * @returns Строки DOM.
   */
  async waitForRows(expectedEmails: string[]): Promise<RowText[]> {
    await this.page.waitForFunction(
      (emails) =>
        [...document.querySelectorAll('app-table-body-row')]
          .map((row) => (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase())
          .join('|') === emails,
      expectedEmails.join('|'),
      { timeout: data.pageLoadTimeoutMs },
    );
    return this.readRows();
  }

  /**
   * Нажимает заголовок столбца, дожидается списка и отрисовки строк в порядке ответа.
   * @param column Столбец.
   * @returns Направление сортировки и порядок строк кейса: статусы для "Status", иначе ключи сотрудников.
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
    const direction = new URL(response.url()).searchParams.get(data.params.sortDir) ?? '';
    const expectedEmails = this.collectEmployeeRows(await response.json()).map((row) =>
      (row.email ?? '').toLowerCase(),
    );
    const rows =
      await test.step(`Дождаться отрисовки строк [столбец=${column.title}, направление=${direction}]`, () =>
        this.waitForRows(expectedEmails));
    const keyByEmail = new Map(
      Object.values(this.employees).map((e) => [e.employeeEmail.toLowerCase(), e.invitee.key]),
    );
    return {
      direction,
      order: rows.map((row) =>
        column.key === 'status' ? row.status : (keyByEmail.get(row.email) ?? row.email),
      ),
    };
  }

  /**
   * Строит ожидаемый порядок строк кейса для столбца и направления.
   * @param column Столбец.
   * @param direction Направление сортировки (asc / desc).
   * @returns Порядок строк кейса.
   */
  buildExpectedOrder(column: SortColumn, direction: string): SortResult {
    const asc = data.expectedAsc[column.key];
    return { direction, order: direction === data.directions.desc ? [...asc].reverse() : asc };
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
      this.buildExpectedOrder(column, actual.direction),
      `Порядок строк по "${column.title}"`,
      expectedResult,
    );
  }

  /** Возвращает исходную сортировку "Employee's Name" по возрастанию (по адресу страницы). */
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

  /**
   * Cleanup: возвращает сортировку "Employee's Name" по возрастанию, удаляет своих сотрудников,
   * очищает поиск, снимает "Show not active" и удаляет письма сотрудников кейса.
   */
  async cleanUpCase(): Promise<void> {
    if (this.loggedIn) {
      await this.openCaseList();
      // Заголовки столбцов есть только у непустого списка: сортировка возвращается до удаления строк.
      if (await this.employeeRows.first().isVisible()) await this.restoreInitialSort();
      for (const employee of Object.values(this.employees)) await employee.deleteOwnRow();
      const list = this.waitForResponse(this.page, (r: Response) =>
        this.isRequest(r, data.employeeListRequest),
      );
      await this.fill(this.employeeSearchInput, '');
      await list;
      await this.setShowNotActive(false);
    }
    for (const employee of Object.values(this.employees)) await employee.deleteInviteMails();
  }

  /**
   * Сценарий AA-901197-001: сортировка списка "Manage Support Personnel" по "Employee's Name", "Email",
   * "Status" и "Registered" (по одному нажатию заголовка на шаг).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 4.1.
   */
  static async checkSupportPersonnelSort({
    supportPersonnelSortPage: personnel,
    expectedResult,
  }: SupportPersonnelSortFixtures): Promise<void> {
    // Шаг 1: заголовок "Employee's Name".
    await personnel.checkColumnSort(data.columns.name, data.expected.nameSort);
    // Шаг 2: заголовок "Email".
    await personnel.checkColumnSort(data.columns.email, data.expected.emailSort);
    // Шаг 3: заголовок "Status".
    await personnel.checkColumnSort(data.columns.status, data.expected.statusSort);
    // Шаг 4: заголовок "Registered".
    await personnel.checkColumnSort(data.columns.registered, expectedResult);
  }
}
