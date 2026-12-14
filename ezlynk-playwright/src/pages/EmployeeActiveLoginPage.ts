import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { EMPLOYEE_ACTIVE_LOGIN as data } from '../testdata/employeeActiveLogin.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeActiveLoginFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeActiveLoginFixtures.js').test>[2]
>[0];

/** Нужные кейсу поля строки ответа GET /api/companyEmployee/list. */
type EmployeeRecord = { email?: string };

/** Нужные кейсу поля ответа GET /api/web-application/operation/info. */
type SessionInfo = { user?: { email?: string } };

/** Сессия браузера: код ответа operation/info и Email пользователя сессии. */
type Session = { status: number; email: string };

/**
 * "Manage Employees" техника A для эмплои кейса: поиск строки по Email, приглашение с завершением
 * регистрации по письму, ожидание статуса "Active" и удаление своего эмплои.
 */
class CaseEmployer extends EmployeeInvitePage {
  /** Есть ли строка эмплои кейса в последнем прочитанном списке. */
  hasEmployeeRow = false;

  /**
   * Связывает "Manage Employees" техника A с отдельной страницей и адресом эмплои кейса.
   * @param page Страница отдельного профиля браузера техника A.
   * @param browser Браузер для отдельного профиля, в котором эмплои завершает регистрацию.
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
   * Находит пункт "Delete employee" (или "Delete invite") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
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

  /** Перезагружает "Manage Employees" и дожидается строки эмплои кейса со статусом "Active". */
  async waitForActiveEmployee(): Promise<void> {
    await this.page.reload({ timeout: data.portalLoadTimeoutMs });
    await this.openEmployeeRow();
    await test.step(`Дождаться строки эмплои кейса в "Manage Employees" [статус=${data.employeeStatus}]`, async () => {
      await this.employeeRow
        .filter({ hasText: data.employeeStatus })
        .waitFor({ timeout: data.portalLoadTimeoutMs });
    });
  }
}

/**
 * Кейс AA-900820-001 глазами зарегистрированного Active эмплои техника A. Preconditions (в отдельных
 * профилях браузера): техник A приглашает эмплои с меткой прогона, эмплои завершает регистрацию по письму,
 * строка эмплои у техника A получает статус "Active"; в профиле теста открыта страница входа без сессии.
 * Сценарий входит эмплои и через "Access now" в блоке "TECHNICIAN" открывает аккаунт эмплои.
 * Cleanup выходит из аккаунта, затем удаляет своего эмплои у техника A и письма ему.
 */
export class EmployeeActiveLoginPage extends PortalSwitchPage {
  /** Браузер теста: в нём открываются отдельные профили техника A и регистрации эмплои. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** "Manage Employees" техника A для эмплои кейса. */
  private employer: CaseEmployer | undefined;

  /** Отдельный профиль браузера техника A. */
  private employerContext: BrowserContext | undefined;

  /**
   * Находит кнопку "Log out" экрана выбора портала.
   * @returns Локатор кнопки.
   */
  get portalSelectorLogOutButton(): Locator {
    return this.page
      .locator('app-mode-selector app-button-icon')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Preconditions: техник A (отдельный профиль браузера) приглашает эмплои кейса, эмплои завершает
   * регистрацию по письму и получает статус "Active"; в профиле теста открыта страница входа без сессии.
   */
  override async prepareCase(): Promise<void> {
    const browser = this.browser;
    if (!browser) throw new Error('Подготовка: не передан браузер для отдельных профилей');
    this.employeeEmail = data.buildEmployeeEmail(this.attempt);
    this.email = this.employeeEmail;
    this.employerContext = await browser.newContext();
    const employer = new CaseEmployer(
      await this.employerContext.newPage(),
      browser,
      this.employeeEmail,
    );
    this.employer = employer;
    await employer.logIn();
    await employer.openEmployeeRow();
    if (employer.hasEmployeeRow)
      throw new Error('Подготовка: эмплои с адресом кейса уже существует');
    await employer.registerEmployee();
    await employer.waitForActiveEmployee();
    await this.openRoute(data.routes.login);
    await this.waitFor(this.loginEmailInput);
    if ((await this.readSession()).status === 200)
      throw new Error('Подготовка: эмплои уже авторизован, ожидалась страница входа без сессии');
  }

  /**
   * Читает сведения о текущей сессии браузера теста.
   * @returns Код ответа operation/info и Email пользователя сессии.
   */
  async readSession(): Promise<Session> {
    return test.step(`Прочитать сведения о сессии [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.infoRequest.path, data.readEnv('WEB_BASE_URL')).href,
      );
      const info = (await response.json().catch(() => ({}))) as SessionInfo;
      return { status: response.status(), email: (info.user?.email ?? '').toLowerCase() };
    });
  }

  /**
   * Шаг 1: в профиле теста вводит Email и пароль эмплои кейса и нажимает "Log in".
   * @returns Ответ POST /api/account/login.
   */
  async logInAsActiveEmployee(): Promise<Response> {
    await this.fill(this.loginEmailInput, this.employeeEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.employeeEmail);
    // Ответ входа приходит раньше, чем загружается портал: ожидание подключается до нажатия "Log in"
    // и ограничено временем загрузки портала, а не таймаутом одного действия.
    const response = this.page.waitForResponse(
      (r: Response) => this.isRequest(r, data.loginRequest),
      {
        timeout: data.portalLoadTimeoutMs,
      },
    );
    await this.submitRelogin();
    return response;
  }

  /**
   * Сравнивает ответ с запросом по пути (без учёта регистра) и методу.
   * @param response Ответ стенда.
   * @param request Путь и метод запроса.
   * @returns true, если ответ относится к запросу.
   */
  isRequest(response: Response, request: { path: string; method: string }): boolean {
    return (
      new URL(response.url()).pathname.toLowerCase() === request.path.toLowerCase() &&
      response.request().method() === request.method
    );
  }

  /**
   * Cleanup: выходит из аккаунта эмплои ("Log out" экрана выбора портала или меню пользователя), затем
   * техник A удаляет своего эмплои и письма ему; профиль техника A закрывается.
   */
  override async cleanUpCase(): Promise<void> {
    const employer = this.employer;
    try {
      if (await this.portalSelectorLogOutButton.isVisible()) {
        await this.waitFor(this.storeLinks.first());
        await this.click(this.portalSelectorLogOutButton);
        await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
          await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
            timeout: data.portalLoadTimeoutMs,
          });
        });
      } else if (await this.userMenuHeader.isVisible()) {
        await this.logOutThroughUserMenu();
      }
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
    try {
      if (!employer) return;
      try {
        await employer.openEmployeeRow();
        if (employer.hasEmployeeRow) await employer.deleteInvite();
      } finally {
        await employer.deleteInviteMails();
      }
    } finally {
      await this.employerContext?.close();
    }
  }

  /**
   * Сценарий AA-900820-001: зарегистрированный Active эмплои входит и через "Access now" в блоке
   * "TECHNICIAN" попадает на страницу аккаунта эмплои.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkActiveEmployeeLogin({
    employeeActiveLoginPage: employee,
    expectedResult,
  }: EmployeeActiveLoginFixtures): Promise<void> {
    // Шаг 1: войти пользователем эмплои кейса.
    const loginResponse = await employee.logInAsActiveEmployee();
    await employee.checkEqual(
      loginResponse.ok(),
      true,
      `Успешность ${data.loginRequest.method} ${data.loginRequest.path}`,
      data.expected.loggedIn,
    );
    await employee.checkUrl(employee.page, data.portalUrl, {}, data.expected.loggedIn);
    await employee.checkEqual(
      await employee.readSession(),
      { status: 200, email: employee.employeeEmail.toLowerCase() },
      'Сессия эмплои (код operation/info и Email пользователя)',
      data.expected.loggedIn,
    );

    // Шаг 2: "Access now" в блоке "TECHNICIAN".
    await employee.openTechnicianPortal();
    await employee.checkUrl(employee.page, data.customersUrl, {}, data.expected.employeeAccount);
    await employee.checkTextContains(
      employee.portalTitle,
      data.texts.employeePortalTitle,
      data.expected.employeeAccount,
    );
    await employee.checkCurrentRole(data.employeeRole, expectedResult);
  }
}
