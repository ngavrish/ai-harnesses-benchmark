import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { EMPLOYEE_EXISTING_PORTAL_SELECT as data } from '../testdata/employeeExistingPortalSelect.js';
import { expect } from '../ui/failureEvidence.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.w8.js';

type EmployeeExistingPortalSelectFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeExistingPortalSelectFixtures.js').test>[2]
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
}

/**
 * Кейс AA-900822-001 глазами существующего эмплои техника A. Preconditions (в отдельных профилях браузера):
 * техник A приглашает эмплои с меткой прогона, эмплои завершает регистрацию по письму, входит в "другом
 * браузере" и открывает портал техника. Профиль браузера теста остаётся чистым: открыта страница входа.
 * Сценарий входит эмплои и проверяет экран выбора портала. Cleanup выходит из аккаунта, затем удаляет
 * своего эмплои у техника A и письма ему.
 */
export class EmployeeExistingPortalSelectPage extends PortalSwitchPage {
  /** Браузер теста: в нём открываются отдельные профили техника A и "другого браузера" эмплои. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** "Manage Employees" техника A для эмплои кейса. */
  private employer: CaseEmployer | undefined;

  /** Отдельный профиль браузера техника A. */
  private employerContext: BrowserContext | undefined;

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
   * Preconditions: техник A (отдельный профиль браузера) приглашает эмплои кейса, эмплои завершает
   * регистрацию по письму и входит в другом профиле браузера; в профиле теста открыта страница входа.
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
    await this.logInFromOtherBrowser(browser);
    await this.openRoute(data.routes.login);
    await this.waitFor(this.loginEmailInput);
  }

  /**
   * Эмплои кейса входит в отдельном профиле браузера ("другой браузер"), открывает портал техника
   * и дожидается аккаунта эмплои; профиль закрывается.
   * @param browser Браузер теста.
   */
  async logInFromOtherBrowser(browser: Browser): Promise<void> {
    const context = await browser.newContext();
    try {
      const other = new PortalSwitchPage(await context.newPage(), data.readEnv('WEB_BASE_URL'));
      other.employeeEmail = this.employeeEmail;
      other.email = this.employeeEmail;
      const code = await other.submitLogin(this.employeeEmail);
      if (code !== data.loginCodes.ok)
        throw new Error(`Подготовка: вход эмплои в другом браузере не удался: код ${code}`);
      await other.openTechnicianPortal();
      await test.step(`Дождаться аккаунта эмплои [роль=${data.employeeRole}]`, async () => {
        await expect
          .poll(async () => (await other.readCurrentAccount()).alias, {
            message: 'Подготовка: роль аккаунта после "Access now" портала техника',
            timeout: data.portalLoadTimeoutMs,
          })
          .toBe(data.employeeRole);
      });
    } finally {
      await context.close();
    }
  }

  /** Шаг 1: в профиле теста вводит Email и пароль эмплои кейса и нажимает "Log in". */
  async logInAsExistingEmployee(): Promise<void> {
    await this.fill(this.loginEmailInput, this.employeeEmail, { sensitive: true });
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.employeeEmail);
    await this.submitRelogin();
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
   * Сценарий AA-900822-001: существующий эмплои, ранее не входивший в этом браузере, после входа видит
   * экран выбора портала.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkExistingEmployeeSeesPortalSelection({
    employeeExistingPortalSelectPage: employee,
    expectedResult,
  }: EmployeeExistingPortalSelectFixtures): Promise<void> {
    // Шаг 1: войти пользователем эмплои кейса в браузере, где он ранее не входил.
    await employee.logInAsExistingEmployee();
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
