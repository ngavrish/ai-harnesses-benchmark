import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import {
  EMPLOYEE_LIST_SORT as data,
  type CaseInvitee,
  type EmployeeKey,
} from '../testdata/employeeListSort.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';

type EmployeeListSortFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeListSortFixtures.js').test>[2]
>[0];

/** Столбец списка эмплои: подпись заголовка и значение sortBy. */
type SortColumn = { title: string; sortBy: string };

/** Порядок строк кейса по направлениям сортировки ("<ключ> <статус>"). */
type SortOrders = Record<string, string[]>;

/** Строка списка в DOM: Email и видимый статус. */
type RowText = { email: string; status: string };

/** Один эмплои кейса в "Manage Employees" техника A: приглашение, статус, удаление и письма. */
class CaseEmployee extends EmployeeInvitePage {
  /**
   * Связывает эмплои кейса со страницей техника A.
   * @param page Браузерная страница техника A.
   * @param invitee Данные эмплои кейса.
   */
  constructor(
    page: Page,
    readonly invitee: CaseInvitee,
  ) {
    super(page);
    this.employeeEmail = invitee.email;
  }

  /** Email эмплои кейса с меткой прогона. */
  override readonly employeeEmail: string;

  /**
   * Находит пункт "Delete employee" или "Delete invite" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page
      .locator('app-context-menu.open app-context-menu-item')
      .filter({ hasText: data.texts.deleteEmployee })
      .first();
  }

  /**
   * Находит список "Status" в строке эмплои кейса.
   * @returns Локатор списка.
   */
  get statusDropdown(): Locator {
    return this.employeeRow.locator('app-dropdown');
  }

  /**
   * Находит пункт списка "Status" в строке эмплои кейса.
   * @param status Текст пункта.
   * @returns Локатор пункта.
   */
  getStatusOption(status: string): Locator {
    return this.statusDropdown
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${status}\\s*$`) });
  }

  /**
   * Находит видимую кнопку модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопок.
   */
  getModalButton(text: RegExp): Locator {
    return this.page.locator('app-modal-responsive app-button:visible').filter({ hasText: text });
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, this.invitee.firstName);
    await this.fill(this.lastNameInput, this.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Нажимает "Send invitation" и ждёт ответа POST приглашения с запасом (он бывает дольше 30 с),
   * затем закрывает оставшиеся окна.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse(
      (r) => this.isRequest(r, { path: '/api/company-employee/operation/invite', method: 'POST' }),
      { timeout: data.inviteResponseTimeoutMs },
    );
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа приглашения [эмплои=${this.invitee.key}]`, () => invited);
    if (!response.ok())
      throw new Error(`Подготовка: приглашение эмплои отклонено: HTTP ${response.status()}`);
    await this.closeInviteModals();
  }

  /** Закрывает окно ошибки долгого запроса ("OK") и окно приглашения ("Cancel"), если они остались открыты. */
  async closeInviteModals(): Promise<void> {
    for (const text of [data.texts.modalOk, data.texts.modalCancel]) {
      if (!(await this.firstNameInput.isVisible())) return;
      const button = this.getModalButton(text).first();
      if (await button.isVisible()) {
        await this.waitForRenderedClickDelay(button);
        await this.click(button);
      }
    }
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /**
   * Выбирает значение в списке "Status" строки эмплои кейса и дожидается сохранения статуса.
   * @param status Текст пункта списка.
   */
  async selectStatus(status: string): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitForRenderedClickDelay(this.statusDropdown);
    await this.click(this.statusDropdown);
    await this.waitFor(this.getStatusOption(status));
    const saved = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.statusRequest),
    );
    await this.click(this.getStatusOption(status));
    await this.checkEqual(
      (await saved).ok(),
      true,
      `Успешность ${data.statusRequest.method} ${data.statusRequest.path}`,
    );
  }

  /** Удаляет строку эмплои кейса (3dot → "Delete employee|invite" → "Delete"), если она есть в списке. */
  async deleteOwnRow(): Promise<void> {
    if ((await this.employeeRow.count()) === 0) return;
    await this.deleteInvite();
    await this.waitFor(this.employeeRow, 'detached');
  }
}

/**
 * Страница "Manage Employees" техника A для кейса AA-900799-001.
 * Preconditions приглашают трёх эмплои кейса (A и B регистрируются по письму в этом порядке, C остаётся Pending),
 * B получает статус "Not active", устанавливается "Show not active", список фильтруется поиском по своей метке.
 * Сценарий сортирует список по четырём столбцам в обе стороны. Cleanup удаляет своих эмплои и письма,
 * возвращает сортировку "Employee's Name" по возрастанию и снимает "Show not active".
 */
export class EmployeeListSortPage extends EmployeeInvitePage {
  /** Эмплои кейса по ключам. */
  readonly employees: Record<EmployeeKey, CaseEmployee>;

  /** Текст поиска, находящий только эмплои кейса. */
  readonly searchQuery: string;

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /**
   * Связывает страницу кейса со страницей техника A, браузером и номером повтора.
   * @param page Браузерная страница техника A.
   * @param browser Браузер для отдельного профиля, в котором эмплои принимают приглашения.
   * @param attempt Номер повтора теста.
   */
  constructor(
    page: Page,
    private readonly browser: Browser,
    attempt: number,
  ) {
    super(page);
    const invitees = data.buildInvitees(attempt);
    this.employees = Object.fromEntries(
      invitees.map((invitee) => [invitee.key, new CaseEmployee(page, invitee)]),
    ) as Record<EmployeeKey, CaseEmployee>;
    this.searchQuery = data.buildSearchQuery(attempt);
  }

  /**
   * Находит поле поиска "Search by name, email".
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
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
   * Находит строки списка эмплои.
   * @returns Локатор строк.
   */
  get employeeRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит заголовок столбца списка эмплои.
   * @param column Столбец.
   * @returns Локатор подписи заголовка.
   */
  getColumnHeader(column: SortColumn): Locator {
    return this.page
      .locator('app-table-header-cell .cell-name')
      .filter({ hasText: new RegExp(`^\\s*${column.title}\\s*$`) });
  }

  /**
   * Проверяет, что ответ — список эмплои с поиском кейса.
   * @param response Ответ стенда.
   * @returns true для GET /api/companyEmployee/list с query кейса.
   */
  isCaseList(response: Response): boolean {
    return (
      this.isRequest(response, data.employeeListRequest) &&
      new URL(response.url()).searchParams.get(data.params.query) === this.searchQuery
    );
  }

  /**
   * Preconditions: техник A на "Manage Employees"; эмплои A (Active) и B (Not active) зарегистрированы
   * по письмам в этом порядке, C приглашён и не принял приглашение; "Show not active" установлен.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.openManageEmployees();
    for (const employee of Object.values(this.employees)) await this.createEmployee(employee);
    await this.openCaseList();
    await this.employees.B.selectStatus(data.statuses.notActive);
    await this.checkElementCount(this.employeeRows, Object.keys(this.employees).length);
  }

  /**
   * Приглашает эмплои кейса кнопкой "Invite employee"; зарегистрируемый принимает приглашение по ссылке
   * из письма в отдельном профиле браузера.
   * @param employee Эмплои кейса.
   */
  async createEmployee(employee: CaseEmployee): Promise<void> {
    await employee.openInviteModal();
    await employee.fillInvitee();
    await employee.sendInvitation();
    if (!employee.invitee.registered) return;
    const message = await employee.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${employee.mailPollSummary}`);
    const context = await this.browser.newContext();
    try {
      const account = new CaseEmployeeAccount(
        await context.newPage(),
        data.readEnv('WEB_BASE_URL'),
      );
      await account.confirmInvite(account.readInviteUrl(message), employee.employeeEmail);
    } finally {
      await context.close();
    }
  }

  /**
   * Открывает "Manage Employees", устанавливает "Show not active" и фильтрует список поиском по метке кейса.
   */
  async openCaseList(): Promise<void> {
    await this.openManageEmployees();
    await this.setShowNotActive(true);
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) === this.searchQuery) return;
    const list = this.waitForResponse(this.page, (r: Response) => this.isCaseList(r));
    await this.fill(this.searchInput, this.searchQuery);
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
      rows.map((row) => {
        const cells = row.querySelectorAll('app-table-body-cell');
        const status = row.querySelector('app-dropdown-match .content') ?? cells[2];
        return {
          email: (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase(),
          status: (status?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        };
      }),
    );
  }

  /**
   * Нажимает заголовок столбца и дожидается списка; ждёт, пока порядок строк в DOM совпадёт с ответом.
   * @param column Столбец.
   * @returns Направление сортировки и порядок строк кейса ("<ключ> <статус>").
   */
  async clickColumnHeader(column: SortColumn): Promise<{ direction: string; order: string[] }> {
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
      order: rows.map((row) => `${keyByEmail.get(row.email) ?? row.email} ${row.status}`),
    };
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
   * Сортирует список по столбцу в каждом доступном направлении (два нажатия заголовка).
   * @param column Столбец.
   * @returns Порядок строк кейса по направлениям.
   */
  async sortByColumn(column: SortColumn): Promise<SortOrders> {
    const orders: SortOrders = {};
    for (let click = 0; click < 2; click++) {
      const { direction, order } = await this.clickColumnHeader(column);
      orders[direction] = order;
    }
    return orders;
  }

  /** Возвращает исходную сортировку "Employee's Name" по возрастанию. */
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
   * Cleanup: возвращает сортировку "Employee's Name" по возрастанию, удаляет своих эмплои,
   * очищает поиск, снимает "Show not active" и удаляет письма эмплои кейса.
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
      await this.fill(this.searchInput, '');
      await list;
      await this.setShowNotActive(false);
    }
    for (const employee of Object.values(this.employees)) await employee.deleteInviteMails();
  }

  /**
   * Сценарий AA-900799-001: сортировка списка эмплои по "Employee's Name", "Email", "Status", "Registered"
   * в обе стороны; строки "Pending" остаются вверху.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeListSort({
    employeeListSortPage: employees,
    expectedResult,
  }: EmployeeListSortFixtures): Promise<void> {
    // Шаг 1: "Employee's Name" в каждом направлении.
    const byName = await employees.sortByColumn(data.columns.name);
    await employees.checkDeepEqual(
      byName,
      data.expectedOrder,
      'Порядок строк по "Employee\'s Name"',
      data.expected.nameSort,
    );
    // Шаг 2: "Email".
    const byEmail = await employees.sortByColumn(data.columns.email);
    await employees.checkDeepEqual(
      byEmail,
      data.expectedOrder,
      'Порядок строк по "Email"',
      data.expected.emailSort,
    );
    // Шаг 3: "Status".
    const byStatus = await employees.sortByColumn(data.columns.status);
    await employees.checkDeepEqual(
      byStatus,
      data.expectedOrder,
      'Порядок строк по "Status"',
      data.expected.statusSort,
    );
    // Шаг 4: "Registered".
    const byRegistered = await employees.sortByColumn(data.columns.registered);
    await employees.checkDeepEqual(
      byRegistered,
      data.expectedOrder,
      'Порядок строк по "Registered"',
      expectedResult,
    );
  }
}
