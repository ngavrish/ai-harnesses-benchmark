import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_FIRST_LOGIN_PORTAL as data } from '../testdata/employeeFirstLoginPortal.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeFirstLoginPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeFirstLoginPortalFixtures.js').test>[2]
>[0];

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
   * в отдельном профиле браузера (логин создаётся с паролем TEST_PASSWORD; в профиле теста эмплои не входит).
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
 * Кейс AA-900821-001 глазами нового эмплои техника A. Preconditions входят техником A, приглашают эмплои
 * с меткой прогона (регистрация по письму в отдельном профиле браузера), выходят и открывают страницу входа.
 * Сценарий входит эмплои и проверяет экран выбора портала. Cleanup выходит из аккаунта, затем удаляет
 * своего эмплои у техника A и письма ему.
 */
export class EmployeeFirstLoginPortalPage extends PortalSwitchPage {
  /** Браузер теста: в нём эмплои завершает регистрацию. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** "Manage Employees" техника A для эмплои кейса. */
  private employer: CaseEmployer | undefined;

  /**
   * Находит компонент экрана выбора портала.
   * @returns Локатор компонента.
   */
  get portalSelector(): Locator {
    return this.page.locator('app-mode-selector');
  }

  /**
   * Находит блок "TECHNICIAN" экрана выбора портала.
   * @returns Локатор блока.
   */
  get technicianPortalBlock(): Locator {
    return this.portalSelector.locator('.mode-content.mode-technician');
  }

  /**
   * Находит блок "FLEET MANAGER" экрана выбора портала.
   * @returns Локатор блока.
   */
  get fleetManagerPortalBlock(): Locator {
    return this.portalSelector.locator('.mode-content.mode-fleetmanager');
  }

  /**
   * Находит кнопку "Log out" экрана выбора портала.
   * @returns Локатор кнопки.
   */
  get portalSelectorLogOutButton(): Locator {
    return this.portalSelector.locator('app-button-icon').filter({ hasText: data.texts.logOut });
  }

  /**
   * Находит заголовок блока экрана выбора портала.
   * @param block Локатор блока.
   * @returns Локатор заголовка блока.
   */
  findPortalBlockHeader(block: Locator): Locator {
    return block.locator('.mode-info-header');
  }

  /**
   * Находит видимую кнопку "Access now" блока экрана выбора портала.
   * @param block Локатор блока.
   * @returns Локатор кнопки.
   */
  findPortalAccessNowButton(block: Locator): Locator {
    return block.locator('app-button-icon:visible').filter({ hasText: data.texts.accessNow });
  }

  /**
   * Preconditions: техник A приглашает нового эмплои кейса, эмплои завершает регистрацию по письму
   * в отдельном профиле браузера и ещё ни разу не входил; техник A выходит, открыта страница входа.
   */
  override async prepareCase(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для приёма приглашения');
    this.employeeEmail = data.buildEmployeeEmail(this.attempt);
    this.email = this.employeeEmail;
    const employer = new CaseEmployer(this.page, this.browser, this.employeeEmail);
    this.employer = employer;
    await this.page.context().clearCookies();
    await employer.logIn();
    await employer.openEmployeeRow();
    if (employer.hasEmployeeRow)
      throw new Error('Подготовка: эмплои с адресом кейса уже существует — он не новый');
    await employer.registerEmployee();
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.waitFor(this.loginEmailInput);
  }

  /** Шаг 1: входит эмплои кейса с паролем TEST_PASSWORD. */
  async logInAsNewEmployee(): Promise<void> {
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok) throw new Error(`Вход эмплои кейса не удался: код ${code}`);
  }

  /**
   * Cleanup: выходит из аккаунта эмплои кнопкой "Log out" экрана выбора портала, затем входит техником A
   * и удаляет своего эмплои и письма ему.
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
      }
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
   * Сценарий AA-900821-001: новый эмплои после первого входа видит экран выбора портала.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNewEmployeeSeesPortalSelection({
    employeeFirstLoginPortalPage: employee,
    expectedResult,
  }: EmployeeFirstLoginPortalFixtures): Promise<void> {
    // Шаг 1: войти пользователем эмплои кейса.
    await employee.logInAsNewEmployee();
    await employee.checkUrl(employee.page, data.onboardingUrl, {}, data.expected.portalSelection);
    await employee.checkTitle(
      employee.page,
      data.onboardingTitle,
      undefined,
      data.expected.portalSelection,
    );
    await employee.checkVisibility(employee.portalSelector, data.expected.portalSelection);
    await employee.waitFor(employee.storeLinks.first());
    await employee.checkText(
      employee.findPortalBlockHeader(employee.technicianPortalBlock),
      data.texts.technician,
      data.expected.portalSelection,
    );
    await employee.checkVisibility(
      employee.findPortalAccessNowButton(employee.technicianPortalBlock),
      data.expected.portalSelection,
    );
    await employee.checkText(
      employee.findPortalBlockHeader(employee.fleetManagerPortalBlock),
      data.texts.fleetManager,
      data.expected.portalSelection,
    );
    await employee.checkVisibility(
      employee.findPortalAccessNowButton(employee.fleetManagerPortalBlock),
      expectedResult,
    );
  }
}
