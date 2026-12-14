import { type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EMPLOYEE_PORTAL_SWITCH as data } from '../testdata/employeePortalSwitch.js';
import { PORTAL_SWITCH as portal } from '../testdata/portalSwitch.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.js';
import { PortalSwitchPage } from './PortalSwitchPage.w8.js';

type EmployeePortalSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/employeePortalSwitchFixtures.js').test>[2]
>[0];

/** "Manage Employees" техника A: приглашение и удаление эмплои прогона, письмо-приглашение. */
class CaseEmployeeInvite extends EmployeeInvitePage {
  /**
   * Связывает страницу "Manage Employees" с браузерной страницей и адресом эмплои прогона.
   * @param page Браузерная страница теста.
   * @param employeeEmail Адрес эмплои прогона.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит пункт удаления открытого меню 3dot: "Delete invite" у ожидающего, "Delete employee" у активного.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /** Вводит "First name", "Last name" и "Email" эмплои прогона в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Портал техника эмплои техника A и меню 9dot для кейса AA-900827-001.
 * Preconditions: техник A приглашает эмплои прогона через "INVITE EMPLOYEE", приглашение принимается
 * по письму с паролем TEST_PASSWORD, эмплои входит и открывает "Customers" портала "Technician".
 * Cleanup: 9dot → "Technician", выход, удаление эмплои прогона техником A и писем.
 */
export class EmployeePortalSwitchPage extends PortalSwitchPage {
  /** Приглашение эмплои прогона (создаётся в Preconditions). */
  private employeeInvite?: CaseEmployeeInvite;

  /**
   * Находит первую кнопку "Got it!" подсказки "You can switch between applications here.".
   * @returns Локатор кнопки.
   */
  override get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true }).first();
  }

  /**
   * Находит заголовок открытого меню 9dot ("APPLICATIONS").
   * @returns Локатор заголовка.
   */
  get applicationsTitle(): Locator {
    return this.switchPortalMenu.locator('.switch-portal-title');
  }

  /**
   * Preconditions: эмплои прогона приглашён техником A и принял приглашение по письму, авторизован
   * и находится на странице "Customers" портала "Technician".
   */
  override async prepareCase(): Promise<void> {
    this.employeeEmail = data.buildEmployeeEmail();
    this.email = this.employeeEmail;
    await this.registerCaseEmployee();
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== portal.loginCodes.ok)
      throw new Error(`Подготовка: вход эмплои прогона не удался: ${code}`);
    await this.openTechnicianPortal();
    await this.openCustomers();
    await this.closeSwitchAppsHint();
    await this.checkAccountRole(data.roles.technicianEmployee);
  }

  /**
   * Техник A приглашает эмплои прогона через "INVITE EMPLOYEE" страницы "Manage Employees",
   * эмплои принимает приглашение по ссылке письма и задаёт пароль TEST_PASSWORD.
   */
  async registerCaseEmployee(): Promise<void> {
    const invite = new CaseEmployeeInvite(this.page, this.employeeEmail);
    this.employeeInvite = invite;
    await this.page.context().clearCookies();
    await invite.logIn();
    await invite.openManageEmployees();
    await invite.openInviteModal();
    await invite.fillInvitee();
    await invite.sendInvitation();
    const message = await invite.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${invite.mailPollSummary}`);
    await this.confirmEmployeeInvite(this.readInviteUrl(message));
  }

  /** Cleanup: через 9dot возвращает портал "Technician", если открыт портал флит-менеджера. */
  async restoreTechnicianPortal(): Promise<void> {
    await this.closeSwitchPortalMenu();
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.fleetPortal)) return;
    if (!(await this.switchPortalToggle.isVisible())) return;
    await this.selectPortal(portal.texts.technician, this.customersLink);
  }

  /** Cleanup: техник A удаляет эмплои прогона из "Manage Employees", затем сессия очищается. */
  async deleteCaseEmployee(): Promise<void> {
    const invite = this.employeeInvite;
    if (!invite) return;
    await this.page.context().clearCookies();
    await invite.logIn();
    await invite.deleteInvitation();
    await invite.deleteInviteMails();
    await this.page.context().clearCookies();
  }

  /**
   * Cleanup: возврат в портал "Technician" через 9dot, выход эмплои и удаление писем, удаление эмплои
   * прогона техником A; каждая операция выполняется и после ошибки предыдущей, ошибки попадают в отчёт.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.restoreTechnicianPortal(),
      () => this.cleanUpSession(),
      () => this.deleteCaseEmployee(),
    ]);
  }

  /**
   * Сценарий AA-900827-001: эмплои на "Customers" портала "Technician" нажимает 9dot (1.1 — список
   * "APPLICATIONS") и выбирает портал "Fleet Manager" (2.1 — открывается выбранный портал).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeSwitchesPortal({
    employeePortalSwitchPage: employee,
    expectedResult,
  }: EmployeePortalSwitchFixtures): Promise<void> {
    // Шаг 1: нажать кнопку 9dot в верхней правой части страницы.
    await employee.click(employee.switchPortalToggle);
    await employee.checkVisibility(employee.switchPortalMenu, data.expected.applications);
    await employee.checkText(
      employee.applicationsTitle,
      data.texts.applicationsTitle,
      data.expected.applications,
    );
    // Шаг 2: выбрать портал "Fleet Manager".
    await employee.click(employee.getPortalItem(portal.texts.fleetManager));
    await employee.waitForPortal(employee.logsLink);
    const expected = data.expected.portalOpened;
    await employee.checkUrl(employee.page, data.fleetLogsUrl, {}, expected);
    await employee.checkCurrentRole(data.roles.fleetManagerGuest, expected);
    await employee.checkText(
      employee.portalTitle,
      data.texts.fleetManagerPortalTitle,
      expectedResult,
    );
  }
}
