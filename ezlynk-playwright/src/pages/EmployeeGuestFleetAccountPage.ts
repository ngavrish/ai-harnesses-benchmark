import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EMPLOYEE_GUEST_FLEET_ACCOUNT as data } from '../testdata/employeeGuestFleetAccount.js';
import { PORTAL_SWITCH as portal } from '../testdata/portalSwitch.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeGuestFleetAccountFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeGuestFleetAccountFixtures.js').test>[2]
>[0];

/** Аккаунт пользователя из ответа GET /api/web-application/operation/info. */
type UserAccount = { masterSignature?: string; roleRealm?: { alias?: string } };

/** Realm-ы ответа GET /api/web-application/operation/info. */
type RealmsInfo = { realms?: { alias?: string; userAccounts?: UserAccount[] }[] };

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
 * Портал техника эмплои техника A и меню 9dot для кейса AA-900829-001.
 * Preconditions: техник A приглашает новый адрес эмплои прогона, приглашение принимается по письму
 * с паролем TEST_PASSWORD, эмплои входит и открывает "Customers" портала техника; аккаунтов на портале
 * флит-менеджера у него нет. Cleanup: 9dot → "Technician", выход, удаление эмплои прогона техником A
 * и писем; гостевой аккаунт флит-менеджера не удаляется (Cleanup кейса).
 */
export class EmployeeGuestFleetAccountPage extends PortalSwitchPage {
  /** Приглашение эмплои прогона (адрес задаётся в Preconditions). */
  private employeeInvite?: CaseEmployeeInvite;

  /**
   * Находит первую кнопку "Got it!" подсказки "You can switch between applications here.".
   * @returns Локатор кнопки.
   */
  override get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true }).first();
  }

  /**
   * Находит контрол "My Fleet Manager Account" своей (main) компании в боковом меню портала флит-менеджера.
   * @returns Локатор контрола.
   */
  get myFleetManagerAccountItem(): Locator {
    return this.ownCompanyItem.filter({ hasText: data.texts.myFleetManagerAccount });
  }

  /**
   * Preconditions: эмплои прогона приглашён техником A и принял приглашение по письму, авторизован
   * и находится на странице "Customers" портала техника; аккаунтов на портале флит-менеджера у него нет.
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
    await this.checkAccountRole(portal.roles.technicianEmployee);
    const fleetAccounts = await this.readFleetAccounts();
    if (fleetAccounts.length > 0)
      throw new Error(
        `Подготовка: у эмплои прогона уже есть аккаунт флит-менеджера: ${fleetAccounts.join(', ')}`,
      );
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

  /**
   * Читает аккаунты пользователя в realm портала флит-менеджера из operation/info.
   * @returns Подписи аккаунтов "<роль>:<владелец>"; владелец — "employee-email", если masterSignature
   * совпадает с Email эмплои прогона, иначе "other".
   */
  async readFleetAccounts(): Promise<string[]> {
    const info = (await this.readAccountInfo()) as RealmsInfo;
    if (!info.realms?.some((realm) => realm.alias === data.fleetRealm))
      throw new Error(`В ответе ${portal.infoRequest.path} нет realm ${data.fleetRealm}`);
    const email = this.employeeEmail.toLowerCase();
    const accounts = info.realms
      .filter((realm) => realm.alias === data.fleetRealm)
      .flatMap((realm) => realm.userAccounts ?? [])
      .map((account) => {
        const owner =
          account.masterSignature?.toLowerCase() === email ? data.ownSignature : 'other';
        return `${account.roleRealm?.alias}:${owner}`;
      });
    test.info().annotations.push({
      type: 'fleet-accounts',
      description: accounts.join(', ') || 'нет',
    });
    return accounts;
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
   * Cleanup: возврат в портал техника, выход эмплои и удаление писем, удаление эмплои прогона техником A;
   * каждая операция выполняется и после ошибки предыдущей, ошибки попадают в отчёт.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.restoreTechnicianPortal(),
      () => this.cleanUpSession(),
      () => this.deleteCaseEmployee(),
    ]);
  }

  /**
   * Сценарий AA-900829-001: эмплои без аккаунта флит-менеджера из "Customers" портала техника через 9dot
   * выбирает портал "Fleet Manager", и на нём создаётся гостевой аккаунт main company.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestFleetAccountCreated({
    employeeGuestFleetAccountPage: employee,
    expectedResult,
  }: EmployeeGuestFleetAccountFixtures): Promise<void> {
    const expected = data.expected.guestAccount;
    // Шаг 1: нажать 9dot.
    await employee.openSwitchPortalMenu();
    // Шаг 2: выбрать портал "Fleet Manager".
    await employee.click(employee.getPortalItem(portal.texts.fleetManager));
    await employee.waitForPortal(employee.logsLink);
    await employee.checkUrl(employee.page, data.fleetLogsUrl, {}, expected);
    await employee.checkText(employee.portalTitle, data.texts.fleetManagerPortalTitle, expected);
    await employee.checkCurrentRole(data.roles.fleetManagerGuest, expected);
    await employee.openSidebar();
    await employee.checkVisibility(employee.myFleetManagerAccountItem, expected);
    await employee.checkContains(
      await employee.readFleetAccounts(),
      `${data.roles.fleetManagerGuest}:${data.ownSignature}`,
      `Аккаунты realm ${data.fleetRealm} (<роль>:<владелец>)`,
      expectedResult,
    );
  }
}
