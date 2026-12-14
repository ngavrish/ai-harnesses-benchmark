import { type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_SHOW_NOT_ACTIVE as data } from '../testdata/employeeShowNotActive.w7.js';
import { isRunName } from '../testdata/runData.w5.js';
import { EmployeeInviteAcceptancePage } from './EmployeeInviteAcceptancePage.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w7-1.js';

type EmployeeShowNotActiveFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeShowNotActiveFixtures.w7.js').test>[2]
>[0];

/** Нужные кейсу поля строки ответа GET /api/companyEmployee/list. */
type EmployeeRecord = { email?: string; status?: string };

/**
 * Страница "Manage Employees" техника A для кейса AA-900796-001.
 * Preconditions приглашают эмплои кейса "AA-900796 inactive" с меткой прогона, регистрируют его по письму
 * в отдельном профиле браузера, выбирают статус "Not active" и снимают чекбокс "Show not active";
 * сценарий устанавливает и снимает чекбокс; Cleanup удаляет своего эмплои и письма ему.
 */
export class EmployeeShowNotActivePage extends EmployeeInvitePage {
  /** Статус эмплои кейса из последнего прочитанного списка (undefined — строки нет). */
  employeeStatus: string | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника, браузером и адресом эмплои кейса.
   * @param page Браузерная страница техника A.
   * @param browser Браузер для отдельного профиля, в котором эмплои принимает приглашение.
   * @param employeeEmail Адрес эмплои кейса с меткой прогона.
   */
  constructor(
    page: Page,
    private readonly browser: Browser,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит чекбокс "Show not active".
   * @returns Локатор поля чекбокса.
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
   * Находит список "Status" в строке эмплои кейса.
   * @returns Локатор списка.
   */
  get statusDropdown(): Locator {
    return this.employeeRow.locator('app-dropdown');
  }

  /**
   * Находит выбранное значение списка "Status" в строке эмплои кейса.
   * @returns Локатор значения.
   */
  get statusValue(): Locator {
    return this.statusDropdown.locator('app-dropdown-match .content');
  }

  /**
   * Находит пункт "Delete employee" (или "Delete invite") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /**
   * Находит пункт открытого списка "Status" в строке эмплои кейса.
   * @param status Текст пункта.
   * @returns Локатор пункта.
   */
  getStatusOption(status: string): Locator {
    return this.statusDropdown
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${status}\\s*$`) });
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Запоминает идентификаторы строк и статус эмплои кейса из ответа списка.
   * @param response Ответ GET /api/companyEmployee/list.
   */
  override async readEmployeeList(response: Response): Promise<void> {
    await super.readEmployeeList(response);
    const body = (await response.json().catch(() => ({}))) as unknown;
    const record: EmployeeRecord | undefined = this.collectEmployeeRows(body).find(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
    // Статус ответа приводится к подписи списка "Status": регистр и пробелы не учитываются.
    const raw = record?.status?.replace(/\s+/g, '').toLowerCase();
    this.employeeStatus =
      Object.values(data.statuses).find(
        (label) => label.replace(/\s+/g, '').toLowerCase() === raw,
      ) ?? record?.status;
  }

  /**
   * Ожидает ответ списка эмплои, отфильтрованного поиском по адресу эмплои кейса.
   * @param showNotActive Ожидаемое состояние чекбокса "Show not active" в запросе (не задано — любое).
   * @returns Ответ GET /api/companyEmployee/list.
   */
  waitForEmployeeList(showNotActive?: boolean): Promise<Response> {
    return this.waitForResponse(this.page, (r: Response) => {
      if (!this.isRequest(r, data.employeeListRequest)) return false;
      const params = new URL(r.url()).searchParams;
      if (params.get(data.searchParam) !== this.employeeEmail) return false;
      return (
        showNotActive === undefined ||
        (params.get(data.showNotActiveParam) === 'true') === showNotActive
      );
    });
  }

  /**
   * Открывает "Manage Employees" и находит строку эмплои кейса поиском "Search by name, email" по его адресу
   * (список постраничный, поиск сохраняется в адресе страницы).
   */
  async openEmployeeRow(): Promise<void> {
    await this.openManageEmployees();
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) === this.employeeEmail) return;
    const list = this.waitForEmployeeList();
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
  }

  /**
   * Устанавливает или снимает чекбокс "Show not active" и читает обновлённый список.
   * @param checked Нужное состояние чекбокса.
   */
  async setShowNotActive(checked: boolean): Promise<void> {
    await this.waitFor(this.showNotActiveLabel);
    if ((await this.showNotActiveCheckbox.isChecked()) === checked) return;
    await this.closeSwitchAppsHint();
    const list = this.waitForEmployeeList(checked);
    await this.click(this.showNotActiveLabel);
    await this.readEmployeeList(await list);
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
    this.employeeStatus = status;
  }

  /**
   * Приглашает эмплои кейса кнопкой "Invite employee" и принимает приглашение по ссылке из письма
   * в отдельном профиле браузера.
   */
  async registerEmployee(): Promise<void> {
    await this.openInviteModal();
    await this.fillInvitee();
    await this.deleteInviteMails();
    await this.sendInvitation();
    const message = await this.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${this.mailPollSummary}`);
    const context = await this.browser.newContext();
    try {
      const invitee = new EmployeeInviteAcceptancePage(
        await context.newPage(),
        data.readEnv('WEB_BASE_URL'),
      );
      await invitee.confirmInvite(invitee.readInviteUrl(message), this.employeeEmail);
    } finally {
      await context.close();
    }
  }

  /**
   * Preconditions: техник A авторизован, эмплои кейса "AA-900796 inactive" приглашён и зарегистрирован
   * по письму, имеет статус "Not active"; открыта "Manage Employees" со снятым чекбоксом "Show not active".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) {
      // Строка прошлой попытки того же прогона: приглашение отправляется заново.
      await this.deleteInvite();
      await this.openEmployeeRow();
    }
    await this.registerEmployee();
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus === data.statuses.active)
      await this.selectStatus(data.statuses.notActive);
    if (this.employeeStatus !== data.statuses.notActive)
      throw new Error(
        `Подготовка: эмплои кейса не в статусе "Not active": ${this.employeeStatus ?? 'нет строки'}`,
      );
    await this.waitFor(this.employeeRow);
    await this.checkText(this.statusValue, data.texts.notActiveStatus);
    await this.setShowNotActive(false);
    await this.waitFor(this.employeeRow, 'hidden');
  }

  /** Cleanup: удаляет своего эмплои (меню 3dot → "Delete employee") и письма ему, снимает "Show not active". */
  async deleteCaseEmployee(): Promise<void> {
    const [local = ''] = this.employeeEmail.split('@');
    if (!isRunName(local)) throw new Error('Cleanup: адрес эмплои без метки прогона не удаляется');
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) {
      // Меню 3dot строки скрыто (visibility: hidden), пока указатель не над строкой.
      await this.hover(this.employeeRow);
      await this.deleteInvite();
    }
    await this.setShowNotActive(false);
  }

  /**
   * Сценарий AA-900796-001: чекбокс "Show not active" показывает и скрывает эмплои со статусом "Not active".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkShowNotActiveTogglesEmployee({
    employeeShowNotActivePage: employees,
    expectedResult,
  }: EmployeeShowNotActiveFixtures): Promise<void> {
    // Шаг 1: установить чекбокс "Show not active".
    await employees.setShowNotActive(true);
    await employees.checkCheckbox(
      employees.showNotActiveCheckbox,
      {},
      data.expected.notActiveShown,
    );
    await employees.checkVisibility(employees.employeeRow, data.expected.notActiveShown);
    await employees.checkText(
      employees.statusValue,
      data.texts.notActiveStatus,
      data.expected.notActiveShown,
    );
    // Шаг 2: снять чекбокс "Show not active".
    await employees.setShowNotActive(false);
    await employees.checkCheckbox(
      employees.showNotActiveCheckbox,
      { not: true },
      data.expected.notActiveHidden,
    );
    await employees.checkUndefined(
      employees.employeeStatus,
      'Эмплои кейса в ответе списка без "Show not active"',
      data.expected.notActiveHidden,
    );
    await employees.checkElementCount(employees.employeeRow, 0, expectedResult);
  }
}
