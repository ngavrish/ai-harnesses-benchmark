import { test, type Page } from '@playwright/test';
import { EMPLOYEE_CCPA_MENU_LINK_ORDER as data } from '../testdata/employeeCcpaMenuLinkOrder.js';
import { CcpaMenuLinkOrderPage } from './CcpaMenuLinkOrderPage.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import {
  CaseEmployeeAccount,
  EmployeeSupportedVehiclesPage,
} from './EmployeeSupportedVehiclesPage.js';

/** "Manage Employees" техника A: приглашение эмплои кейса AA-901121-001 и письма ему. */
class CaseEmployeeInvite extends EmployeeInvitePage {
  /** Email эмплои кейса. */
  override readonly employeeEmail: string;

  /**
   * Связывает страницу "Manage Employees" с браузерной страницей и адресом эмплои кейса.
   * @param page Браузерная страница теста.
   * @param employeeEmail Адрес эмплои кейса.
   */
  constructor(page: Page, employeeEmail: string) {
    super(page);
    this.employeeEmail = employeeEmail;
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Вход эмплои кейса AA-901121-001 на стартовую страницу; при отсутствии логина техник A приглашает
 * эмплои через "INVITE EMPLOYEE", эмплои принимает приглашение по письму с паролем TEST_PASSWORD.
 */
class CaseEmployeeSession extends EmployeeSupportedVehiclesPage {
  /** Email эмплои кейса (с меткой прогона). */
  override readonly employeeEmail = data.buildEmployeeEmail();

  /** Приглашение техника A, письма которого удаляются в Cleanup. */
  private caseInvite?: CaseEmployeeInvite;

  /** Техник A приглашает эмплои кейса; эмплои открывает ссылку письма и задаёт пароль. */
  override async registerEmployee(): Promise<void> {
    await this.page.context().clearCookies();
    const invite = new CaseEmployeeInvite(this.page, this.employeeEmail);
    this.caseInvite = invite;
    await invite.prepareCase();
    await invite.openInviteModal();
    await invite.fillInvitee();
    await invite.sendInvitation();
    const message = await invite.waitForInviteMail();
    if (!message) throw new Error(`Письмо-приглашение не пришло: ${invite.mailPollSummary}`);
    const account = new CaseEmployeeAccount(this.page, data.readEnv('WEB_BASE_URL'));
    await account.confirmInvite(account.readInviteUrl(message), this.employeeEmail);
  }

  /** Cleanup: удаляет письма-приглашения эмплои кейса, если приглашение отправлялось. */
  override async cleanUpCase(): Promise<void> {
    if (this.caseInvite) await this.caseInvite.deleteInviteMails();
  }
}

/**
 * Меню пользователя эмплои техника A кейса AA-901121-001.
 * Локаторы меню, шаг 1, закрытие меню и сценарий 1.1 наследуются от CcpaMenuLinkOrderPage;
 * Preconditions — эмплои кейса вошёл в AA web и открыта стартовая страница.
 */
export class EmployeeCcpaMenuLinkOrderPage extends CcpaMenuLinkOrderPage {
  /** Подготовка эмплои кейса и его вход. */
  private readonly session = new CaseEmployeeSession(this.page);

  /**
   * Выполняет Preconditions: эмплои кейса существует и вошёл, стартовая страница загружена.
   */
  override async prepareCase(): Promise<void> {
    await this.session.prepareCase();
    await test.step(`Дождаться загрузки стартовой страницы [кейс=${data.caseId}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      await this.userMenuHeader.waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /** Cleanup: закрывает меню пользователя и удаляет письма-приглашения кейса. */
  async cleanUpCase(): Promise<void> {
    await this.closeUserMenu();
    await this.session.cleanUpCase();
  }
}
