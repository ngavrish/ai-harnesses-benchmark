import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Response,
} from '@playwright/test';
import { EMPLOYEE_ACTIVATION as activation } from '../testdata/employeeActivation.js';
import { EMPLOYEE_ACCOUNT_SWITCH as data } from '../testdata/employeeAccountSwitch.js';
import { expect } from '../ui/failureEvidence.js';
import { EmployeeActivationPage } from './EmployeeActivationPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeAccountSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeAccountSwitchFixtures.js').test>[2]
>[0];

/**
 * "Manage Employees" техника A во второй браузерной сессии: приглашение пользователя кейса и приём
 * приглашения по письму (статус "Active"); Cleanup удаляет строку эмплои кейса.
 */
class CaseOwnerEmployees extends EmployeeActivationPage {
  /** Вводит "First name", "Last name" и "Email" пользователя кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Preconditions: техник A приглашает пользователя кейса через "INVITE EMPLOYEE", тот принимает приглашение
   * по письму с паролем TEST_PASSWORD; строка эмплои кейса в "Manage Employees" — "Active".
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
    if (this.employeeStatus !== activation.statuses.active)
      throw new Error(
        `Подготовка: эмплои кейса не в статусе "Active": ${this.employeeStatus ?? 'нет строки'}`,
      );
  }

  /** Cleanup: удаляет своего эмплои (меню 3dot → "Delete employee"/"Delete invite"), если строка есть. */
  override async cleanUpCase(): Promise<void> {
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
    if (this.employeeStatus !== undefined) await this.deleteInvite();
  }
}

/**
 * Блок аккаунтов бокового меню глазами пользователя кейса AA-900828-001, у которого есть собственный аккаунт
 * техника (main company) и аккаунт эмплои техника A. Preconditions во второй браузерной сессии техника A
 * приглашают пользователя с меткой прогона и принимают приглашение по письму; страница теста входит
 * пользователем, регистрирует собственный аккаунт техника, выбирает его и открывает "Customers".
 * Сценарий выбирает "Employee at autotester" в "Roles Shared with Me", затем свой аккаунт.
 * Cleanup выходит из аккаунта, затем техник A удаляет своего эмплои и письма ему.
 */
export class EmployeeAccountSwitchPage extends PortalSwitchPage {
  /** Браузер теста: в нём открывается сессия техника A. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса пользователя. */
  attempt = 0;

  /** Контекст второй браузерной сессии техника A. */
  private ownerContext: BrowserContext | undefined;

  /** "Manage Employees" техника A во второй сессии. */
  private ownerEmployees: CaseOwnerEmployees | undefined;

  /**
   * Данные формы "Fill in to complete the registration" собственного аккаунта техника пользователя кейса.
   * @returns "Name displayed" (с меткой прогона) и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.technicianForm;
  }

  /**
   * Находит видимый пункт роли эмплои "Employee at autotester" раскрытого "Roles Shared with Me".
   * @returns Локатор пункта.
   */
  get employeeRoleItem(): Locator {
    return this.page.locator('li.account-item:visible').filter({ hasText: data.texts.employeeAt });
  }

  /**
   * Находит видимый заголовок портала в шапке.
   * @returns Локатор заголовка.
   */
  get visiblePortalTitle(): Locator {
    return this.page.locator('app-portal-title:visible').first();
  }

  /**
   * Preconditions: во второй сессии техник A приглашает пользователя кейса, тот принимает приглашение
   * по письму; страница теста входит пользователем, заполняет форму "Fill in to complete the registration"
   * (собственный аккаунт техника), выбирает свой аккаунт и открывает "Customers".
   */
  override async prepareCase(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для сессии техника A');
    this.employeeEmail = data.buildEmployeeEmail(this.attempt);
    this.email = this.employeeEmail;
    this.ownerContext = await this.browser.newContext();
    this.ownerEmployees = new CaseOwnerEmployees(
      await this.ownerContext.newPage(),
      this.browser,
      this.employeeEmail,
    );
    await this.ownerEmployees.prepareCase();
    await this.page.context().clearCookies();
    await this.openRoute(data.routes.login);
    await this.waitFor(this.loginEmailInput);
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Подготовка: вход пользователя кейса не удался: код ${code}`);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.portalLoadTimeoutMs });
    await this.registerTechnician();
    await this.openTechnicianPortal();
    await this.selectOwnAccount(data.roles.ownTechnician);
    await this.openCustomers();
    await this.closeSwitchAppsHint();
    await this.checkCurrentAccount(data.roles.ownTechnician, data.ownCompany);
  }

  /**
   * Открывает страницу стенда с ожиданием загрузки портала: под нагрузкой стенд отдаёт страницы дольше минуты.
   * @param path Путь страницы стенда.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.readEnv('WEB_BASE_URL')).href, {
        timeout: data.portalLoadTimeoutMs,
      });
    });
  }

  /**
   * Регистрирует собственный аккаунт техника: стенд не открывает "/wp/technician/create" в аккаунте эмплои,
   * поэтому форма "Fill in to complete the registration" открывается пунктом "My Technician Account"
   * бокового меню (ответ F.89); затем "Name displayed", "Send replies to", "Contact phone" и "Submit".
   */
  override async registerTechnician(): Promise<void> {
    await this.openTechnicianPortal();
    await this.openSidebar();
    await this.click(this.ownCompanyItem);
    await this.emailInput.waitFor({ timeout: data.portalLoadTimeoutMs });
    await this.checkValue(this.emailInput, this.email);
    await this.fill(this.nameInput, this.technicianForm.name);
    await this.fill(this.supportEmailInput, this.email, { sensitive: true });
    await this.fill(this.phoneInput, this.technicianForm.phone);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.technicianRequest),
    );
    await this.waitForClickDelay();
    await this.click(this.submitButton);
    const result = await response;
    if (!result.ok())
      throw new Error(
        `Подготовка: ${data.technicianRequest.path}: HTTP ${result.status()} ${await result.text()}`,
      );
    await this.checkAccountRole(data.roles.ownTechnician);
  }

  /**
   * Дожидается смены текущего аккаунта пользователя на аккаунт с заданной ролью и загрузки портала.
   * @param alias Алиас роли ожидаемого аккаунта.
   */
  async waitForAccount(alias: string): Promise<void> {
    await test.step(`Дождаться смены аккаунта [роль=${alias}]`, async () => {
      await expect
        .poll(async () => (await this.readCurrentAccount()).alias, {
          message: 'Роль текущего аккаунта после выбора в блоке аккаунтов',
          timeout: data.portalLoadTimeoutMs,
        })
        .toBe(alias);
    });
    await this.waitForPortalUrl(data.portalUrl);
    await this.waitForPortal(this.customersLink);
  }

  /** Шаг 1: в боковом меню раскрывает "Roles Shared with Me" и выбирает "Employee at autotester". */
  async selectEmployeeRole(): Promise<void> {
    await this.openSidebar();
    await this.click(this.rolesSharedWithMeToggle);
    await this.click(this.employeeRoleItem);
    await this.waitForAccount(data.roles.technicianEmployee);
  }

  /** Шаг 2: в боковом меню выбирает свой аккаунт (пункт с именем аккаунта над "Roles Shared with Me"). */
  async selectOwnAccountItem(): Promise<void> {
    await this.openSidebar();
    await this.click(this.ownCompanyItem);
    await this.waitForAccount(data.roles.ownTechnician);
  }

  /**
   * Cleanup: выходит из аккаунта пользователя кейса; во второй сессии техник A удаляет своего эмплои
   * и письма ему, затем сессия закрывается.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      // После шага 2 открыт собственный аккаунт пользователя: возврат в него не нужен.
      await this.cleanUpSession();
    } finally {
      try {
        if (this.ownerEmployees) {
          await this.ownerEmployees.cleanUpCase();
          await this.ownerEmployees.deleteInviteMails();
        }
      } finally {
        await this.ownerContext?.close();
      }
    }
  }

  /**
   * Сценарий AA-900828-001: пользователь с собственным аккаунтом техника и аккаунтом эмплои выбирает
   * в блоке аккаунтов "Employee at autotester" (открывается аккаунт эмплои, "(EMPLOYEE)" в заголовке),
   * затем свой аккаунт (открывается собственный аккаунт).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeAccountSwitch({
    employeeAccountSwitchPage: portal,
    expectedResult,
  }: EmployeeAccountSwitchFixtures): Promise<void> {
    // Шаг 1: в блоке аккаунтов выбрать роль из "Roles Shared with Me" ("Employee at autotester").
    await portal.selectEmployeeRole();
    await portal.checkCurrentAccount(
      data.roles.technicianEmployee,
      data.employerCompany,
      data.expected.employeeAccount,
    );
    await portal.checkText(
      portal.visiblePortalTitle,
      data.texts.employeePortalTitle,
      data.expected.employeeAccount,
    );
    // Шаг 2: выбрать свой аккаунт (пункт с именем аккаунта над "Roles Shared with Me").
    await portal.selectOwnAccountItem();
    await portal.checkCurrentAccount(
      data.roles.ownTechnician,
      data.ownCompany,
      data.expected.ownAccount,
    );
    await portal.checkNotEmployeeTitle(data.expected.ownAccount);
    await portal.checkText(portal.visiblePortalTitle, data.texts.ownPortalTitle, expectedResult);
  }
}
