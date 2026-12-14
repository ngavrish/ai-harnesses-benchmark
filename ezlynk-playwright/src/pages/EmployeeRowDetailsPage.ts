import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_ROW_DETAILS as data } from '../testdata/employeeRowDetails.js';
import { isRunName } from '../testdata/runData.js';
import { EmployeeActivationPage } from './EmployeeActivationPage.js';

type EmployeeRowDetailsFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeRowDetailsFixtures.js').test>[2]
>[0];

/** Нужные кейсу поля строки ответа GET /api/companyEmployee/list. */
type EmployeeRecord = { email?: string; registrationDate?: string | null };

/**
 * Эмплои кейса AA-900794-001 на странице "Manage Employees" техника A: приглашение с "Last name" кейса,
 * регистрация по письму, статус, зафиксированная дата регистрации и ячейки строки.
 * Сценарий кейса — статический метод checkEmployeeRowsShowDetails.
 */
export class EmployeeRowDetailsPage extends EmployeeActivationPage {
  /** Дата регистрации эмплои из ответа списка (UTC без зоны), зафиксированная в Preconditions. */
  registrationDate: string | undefined;

  /**
   * Связывает эмплои кейса с браузерной страницей техника A.
   * @param page Браузерная страница техника A.
   * @param browser Браузер для отдельного профиля, в котором эмплои принимает приглашение.
   * @param employeeEmail Адрес эмплои кейса с меткой прогона.
   * @param lastName "Last name" эмплои кейса ("active" или "inactive").
   */
  constructor(
    page: Page,
    browser: Browser,
    employeeEmail: string,
    readonly lastName: string,
  ) {
    super(page, browser, employeeEmail);
  }

  /**
   * Возвращает полное имя эмплои кейса ("Employee's Name").
   * @returns Имя "AA-900794 <Last name>".
   */
  get fullName(): string {
    return `${data.firstName} ${this.lastName}`;
  }

  /**
   * Находит ячейку имени ("Employee's Name") в строке эмплои кейса.
   * @returns Локатор ячейки.
   */
  get nameCell(): Locator {
    return this.employeeRow.locator('.name');
  }

  /**
   * Находит ячейку Email в строке эмплои кейса.
   * @returns Локатор ячейки.
   */
  get emailCell(): Locator {
    return this.employeeRow.locator('.email');
  }

  /**
   * Находит ячейку телефона в строке эмплои кейса.
   * @returns Локатор ячейки.
   */
  get phoneCell(): Locator {
    return this.employeeRow.locator('app-table-body-cell').nth(data.columnIndex.phone);
  }

  /**
   * Находит ячейку "Registered" в строке эмплои кейса.
   * @returns Локатор ячейки.
   */
  get registeredCell(): Locator {
    return this.employeeRow.locator('app-table-body-cell').nth(data.columnIndex.registered);
  }

  /**
   * Находит заголовок колонки таблицы эмплои по индексу.
   * @param index Индекс колонки.
   * @returns Локатор заголовка.
   */
  getHeaderCell(index: number): Locator {
    return this.page.locator('app-table-header-cell').nth(index);
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.firstName);
    await this.fill(this.lastNameInput, this.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Запоминает статус и дату регистрации эмплои кейса из ответа списка.
   * @param response Ответ GET /api/companyEmployee/list.
   */
  override async readEmployeeList(response: Response): Promise<void> {
    await super.readEmployeeList(response);
    const body = (await response.json().catch(() => ({}))) as unknown;
    const record: EmployeeRecord | undefined = this.collectEmployeeRows(body).find(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
    if (record?.registrationDate) this.registrationDate = record.registrationDate;
  }

  /** Находит строку эмплои кейса поиском "Search by name, email" по его адресу без перехода со страницы. */
  async findEmployeeRow(): Promise<void> {
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) !== this.employeeEmail) {
      const list = this.waitForEmployeeList();
      await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
      await this.readEmployeeList(await list);
    }
    await this.waitFor(this.employeeRow);
  }

  /**
   * Preconditions для эмплои кейса: приглашение кнопкой "Invite employee", регистрация по ссылке из письма
   * без телефона, нужный статус в списке "Status" и фиксация даты регистрации.
   * @param status Нужный статус эмплои ("Active" или "Not active").
   */
  async prepareEmployee(status: string): Promise<void> {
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
    if (this.employeeStatus !== status) await this.selectStatus(status);
    await this.waitFor(this.employeeRow);
    await this.checkText(this.statusValue, new RegExp(`^\\s*${status}\\s*$`));
    if (!this.registrationDate)
      throw new Error(`Подготовка: у эмплои "${this.fullName}" нет даты регистрации в списке`);
    test.info().annotations.push({
      type: 'registration-date',
      description: `${this.fullName}: ${this.registrationDate} (UTC)`,
    });
  }

  /**
   * Строит текст даты регистрации в формате строки ("M/D/YY h:mm AM") в часовом поясе браузера.
   * @returns Ожидаемый текст ячейки "Registered".
   */
  async formatRegistrationDate(): Promise<string> {
    const iso = this.registrationDate ?? '';
    return test.step(`Прочитать дату регистрации в часовом поясе браузера [эмплои=${this.fullName}]`, () =>
      this.page.evaluate((value) => {
        const utc = /[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`;
        return new Intl.DateTimeFormat('en-US', {
          month: 'numeric',
          day: 'numeric',
          year: '2-digit',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
          .format(new Date(utc))
          .replace(',', '')
          .replace(/[\s\u202f]+/g, ' ');
      }, iso));
  }

  /**
   * Проверяет строку эмплои кейса: имя, Email, статус, телефон "—" и дату регистрации.
   * @param status Ожидаемый статус.
   * @param expectedResult Пункт Expected results.
   */
  async checkRowDetails(status: string, expectedResult: string): Promise<void> {
    await this.checkText(this.getHeaderCell(0), data.columns.name, expectedResult);
    await this.checkText(this.nameCell, new RegExp(`^\\s*${this.fullName}\\s*$`), expectedResult);
    await this.checkText(this.getHeaderCell(1), data.columns.email, expectedResult);
    await this.checkText(this.emailCell, this.employeeEmail, expectedResult);
    await this.checkText(this.getHeaderCell(2), data.columns.status, expectedResult);
    await this.checkText(this.statusValue, new RegExp(`^\\s*${status}\\s*$`), expectedResult);
    await this.checkTextContains(
      this.getHeaderCell(data.columnIndex.phone),
      data.columns.phone,
      expectedResult,
    );
    await this.checkText(this.phoneCell, data.emptyPhone, expectedResult);
    await this.checkText(
      this.getHeaderCell(data.columnIndex.registered),
      data.columns.registered,
      expectedResult,
    );
    await this.checkText(this.registeredCell, data.registeredFormat, expectedResult);
    const registered = await this.formatRegistrationDate();
    await this.checkText(
      this.registeredCell,
      new RegExp(`^\\s*${registered.replace(/[/:]/g, '\\$&').replace(/ /g, '\\s+')}\\s*$`),
      expectedResult,
    );
  }

  /** Cleanup: удаляет своего эмплои (меню 3dot → "Delete employee") и письма ему. */
  async deleteCaseEmployee(): Promise<void> {
    const [local = ''] = this.employeeEmail.split('@');
    if (!isRunName(local)) throw new Error('Cleanup: адрес эмплои без метки прогона не удаляется');
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) await this.deleteInvite();
    await this.deleteInviteMails();
  }

  /**
   * Сценарий AA-900794-001: в строках эмплои со статусами "Active" и "Not active" отображаются имя, Email,
   * статус, телефон "—" и дата регистрации.
   * @param fixtures Подготовленные эмплои кейса и текст ожидаемого результата.
   */
  static async checkEmployeeRowsShowDetails({
    employeeRowDetails: { active, inactive },
    expectedResult,
  }: EmployeeRowDetailsFixtures): Promise<void> {
    // Шаг 1: строка эмплои со статусом "Active".
    await active.findEmployeeRow();
    await active.checkRowDetails(data.statuses.active, data.expected.activeRow);
    // Шаг 2: установить чекбокс "Show not active".
    await active.setShowNotActive(true);
    // Шаг 3: строка эмплои со статусом "Not active".
    await inactive.findEmployeeRow();
    await inactive.checkRowDetails(data.statuses.notActive, data.expected.notActiveRow);
    await inactive.checkText(
      inactive.statusValue,
      new RegExp(`^\\s*${data.statuses.notActive}\\s*$`),
      expectedResult,
    );
  }
}
