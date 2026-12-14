import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_LAST_PORTAL_RELOGIN as data } from '../testdata/employeeLastPortalRelogin.js';
import { expect } from '../ui/failureEvidence.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeLastPortalReloginFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeLastPortalReloginFixtures.js').test>[2]
>[0];

/** Имя и фамилия эмплои в окне "INVITE EMPLOYEE". */
type InviteeName = { firstName: string; lastName: string };

/** Нужные кейсу поля строки ответа GET /api/companyEmployee/list. */
type EmployeeRecord = { email?: string };

/**
 * "Manage Employees" техника A для эмплои кейса: поиск строки по Email, приглашение с завершением
 * регистрации по письму и удаление своего эмплои.
 */
class CaseEmployer extends EmployeeInvitePage {
  /** Есть ли строка эмплои кейса в последнем прочитанном списке. */
  hasEmployeeRow = false;

  /**
   * Связывает "Manage Employees" техника A с браузерной страницей теста и адресом эмплои кейса.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного профиля, в котором эмплои завершает регистрацию.
   * @param employeeEmail Адрес эмплои кейса с меткой прогона.
   * @param invitee Имя и фамилия эмплои в окне "INVITE EMPLOYEE".
   */
  constructor(
    page: Page,
    private readonly browser: Browser,
    override readonly employeeEmail: string,
    private readonly invitee: InviteeName,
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
   * Находит пункт "Delete employee" (или "Delete invite") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, this.invitee.firstName);
    await this.fill(this.lastNameInput, this.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Запоминает идентификаторы строк и наличие строки эмплои кейса в ответе списка.
   * @param response Ответ GET /api/companyEmployee/list.
   */
  override async readEmployeeList(response: Response): Promise<void> {
    await super.readEmployeeList(response);
    const body = (await response.json().catch(() => ({}))) as unknown;
    this.hasEmployeeRow = this.collectEmployeeRows(body).some(
      (row: EmployeeRecord) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
  }

  /**
   * Ожидает ответ списка эмплои, отфильтрованного поиском по адресу эмплои кейса.
   * @returns Ответ GET /api/companyEmployee/list.
   */
  waitForEmployeeList(): Promise<Response> {
    return this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.searchParam) === this.employeeEmail,
    );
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
   * Приглашает эмплои кейса кнопкой "Invite employee" и завершает регистрацию по ссылке из письма
   * в отдельном профиле браузера (логин создаётся с паролем TEST_PASSWORD).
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
      const invitee = new CaseEmployeeAccount(
        await context.newPage(),
        data.readEnv('WEB_BASE_URL'),
      );
      await invitee.confirmInvite(invitee.readInviteUrl(message), this.employeeEmail);
    } finally {
      await context.close();
    }
  }
}

/**
 * Кейс AA-900826-001 глазами эмплои техника A. Preconditions: техник A приглашает эмплои с меткой прогона
 * (регистрация по письму в отдельном профиле браузера); эмплои входит в браузере теста, открывает портал
 * "Technician" в аккаунте эмплои и выходит через меню пользователя (cookie браузера сохраняются).
 * Сценарий входит эмплои повторно и проверяет, что открылись тот же портал и аккаунт. Cleanup выходит
 * из аккаунта, затем удаляет своего эмплои у техника A и письма ему.
 */
export class EmployeeLastPortalReloginPage extends PortalSwitchPage {
  /** Браузер теста: в нём эмплои завершает регистрацию. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** "Manage Employees" техника A для эмплои кейса. */
  private employer: CaseEmployer | undefined;

  /**
   * Preconditions: эмплои кейса принял приглашение техника A, вошёл в браузере теста, открыл портал
   * "Technician" в аккаунте эмплои ("(EMPLOYEE)" в заголовке) и вышел; открыта страница входа.
   */
  override async prepareCase(): Promise<void> {
    await this.prepareEmployeeSession();
    // Выход без clearCookies: браузер помнит последний портал и аккаунт для повторного входа.
    await this.logOutThroughUserMenu();
    await this.waitFor(this.loginEmailInput);
  }

  /**
   * Строит адрес эмплои кейса с меткой прогона и номером повтора.
   * @returns Адрес эмплои кейса.
   */
  get caseEmployeeEmail(): string {
    return data.buildEmployeeEmail(this.attempt);
  }

  /**
   * Находит имя и фамилию эмплои кейса для окна "INVITE EMPLOYEE".
   * @returns Имя и фамилия эмплои.
   */
  get inviteeName(): InviteeName {
    return data.invitee;
  }

  /**
   * Техник A приглашает эмплои кейса, эмплои завершает регистрацию по письму, входит в браузере теста
   * и открывает портал "Technician" в аккаунте эмплои ("(EMPLOYEE)" в заголовке).
   */
  async prepareEmployeeSession(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для приёма приглашения');
    this.employeeEmail = this.caseEmployeeEmail;
    this.email = this.employeeEmail;
    const employer = new CaseEmployer(
      this.page,
      this.browser,
      this.employeeEmail,
      this.inviteeName,
    );
    this.employer = employer;
    await this.page.context().clearCookies();
    await employer.logIn();
    await employer.openEmployeeRow();
    if (employer.hasEmployeeRow)
      throw new Error('Подготовка: эмплои с адресом кейса уже существует');
    await employer.registerEmployee();
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Подготовка: вход эмплои кейса не удался: код ${code}`);
    await this.openTechnicianPortal();
    await this.waitForEmployeeAccount();
  }

  /** Дожидается аккаунта эмплои техника A (роль technicianEmployee) в открытом портале техника. */
  async waitForEmployeeAccount(): Promise<void> {
    await test.step(`Дождаться аккаунта эмплои [роль=${data.employeeRole}]`, async () => {
      await expect
        .poll(async () => (await this.readCurrentAccount()).alias, {
          message: 'Подготовка: роль аккаунта после "Access now" портала техника',
          timeout: data.portalLoadTimeoutMs,
        })
        .toBe(data.employeeRole);
      await this.waitFor(this.portalTitle);
    });
  }

  /** Шаг 1: в том же браузере вводит Email и пароль эмплои кейса и нажимает "Log in". */
  async logInAgainAsEmployee(): Promise<void> {
    await this.fill(this.loginEmailInput, this.employeeEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.employeeEmail);
    await this.submitRelogin();
  }

  /**
   * Cleanup: выходит из аккаунта эмплои через меню пользователя, затем входит техником A и удаляет
   * своего эмплои и письма ему.
   */
  override async cleanUpCase(): Promise<void> {
    const employer = this.employer;
    try {
      if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
    if (!employer) return;
    try {
      await this.page.context().clearCookies();
      await employer.logIn();
      await employer.openEmployeeRow();
      if (employer.hasEmployeeRow) await employer.deleteInvite();
    } finally {
      await employer.deleteInviteMails();
    }
  }

  /**
   * Сценарий AA-900826-001: эмплои, последним открывавший портал "Technician" в аккаунте эмплои,
   * после повторного входа попадает в тот же портал и аккаунт.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeOpensLastPortal({
    employeeLastPortalReloginPage: employee,
    expectedResult,
  }: EmployeeLastPortalReloginFixtures): Promise<void> {
    // Шаг 1: войти пользователем эмплои кейса в том же браузере.
    await employee.logInAgainAsEmployee();
    await employee.checkUrl(employee.page, data.customersUrl, {}, data.expected.lastPortal);
    await employee.checkVisibility(employee.customersLink, data.expected.lastPortal);
    await employee.checkText(
      employee.portalTitle,
      data.employeePortalTitle,
      data.expected.lastPortal,
    );
    await employee.checkCurrentRole(data.employeeRole, expectedResult);
  }
}
