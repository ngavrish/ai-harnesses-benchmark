import { test, type Locator, type Page, type Response } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w7.js';
import { EMPLOYEE_INVITE } from '../testdata/employeeInvite.w5.js';
import { FLEET_EMPLOYEE_INVITE as data } from '../testdata/fleetEmployeeInvite.w7.js';
import { PORTAL_SWITCH as portal } from '../testdata/portalSwitch.w6.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w7-1.js';
import { PortalSwitchPage } from './PortalSwitchPage.w7-1.js';

type FleetEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetEmployeeInviteFixtures.w7.js').test>[2]
>[0];

/**
 * "Manage Employees" техника A: приглашение эмплои флит-менеджера, письмо о регистрации эмплои по IMAP
 * и удаление приглашения. Письма эмплои, бывшие в ящике до "Send invitation" (например, приглашение
 * флит-менеджера из Preconditions), письмом техника A не считаются.
 */
class CaseTechnicianInvite extends EmployeeInvitePage {
  /** UID писем эмплои, лежавших в ящике до отправки приглашения техником A. */
  private readonly previousMailUids = new Set<number>();

  /**
   * Связывает страницу "Manage Employees" с браузерной страницей и адресом эмплои флит-менеджера.
   * @param page Браузерная страница теста.
   * @param employeeEmail Адрес эмплои флит-менеджера.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Открывает "Manage Employees" и оставляет в списке только строки с Email эмплои: список техника A
   * общий для всех прогонов и выдаётся страницами.
   */
  override async openManageEmployees(): Promise<void> {
    await super.openManageEmployees();
    await this.filterEmployeesByEmail();
  }

  /**
   * Вводит Email эмплои в "Search by name, email" и запоминает его строки из ответа списка;
   * повторный поиск сначала очищает поле, чтобы список запросился заново.
   */
  async filterEmployeesByEmail(): Promise<void> {
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) !== '') await this.fill(this.searchInput, '');
    const list = this.waitForResponse(this.page, (r: Response) => this.isEmployeeSearch(r));
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
  }

  /**
   * Сравнивает ответ со списком эмплои, отфильтрованным по Email эмплои ("+" может прийти пробелом).
   * @param response Ответ стенда.
   * @returns true, если это список с поиском по Email эмплои.
   */
  isEmployeeSearch(response: Response): boolean {
    const query = new URL(response.url()).searchParams.get('query') ?? '';
    return (
      this.isRequest(response, EMPLOYEE_INVITE.employeeListRequest) &&
      query.replace(/ /g, '+').toLowerCase() === this.employeeEmail.toLowerCase()
    );
  }

  /** Шаг 2: вводит "First name" AA-900808, "Last name" fmemp и Email эмплои флит-менеджера. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /** Шаг 3: запоминает письма эмплои в ящике и нажимает "Send invitation". */
  override async sendInvitation(): Promise<void> {
    await test.step(`Запомнить письма эмплои до приглашения [приглашаемый=${data.invitee.firstName}]`, async () => {
      for (const message of await super.findInviteMails()) this.previousMailUids.add(message.uid);
    });
    await super.sendInvitation();
  }

  /**
   * Ищет письма эмплои, пришедшие после нажатия "Send invitation".
   * @returns Новые письма эмплои.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter(
      (message) => !this.previousMailUids.has(message.uid),
    );
  }

  /** Удаляет из ящика все письма эмплои, включая письма, бывшие до приглашения. */
  override async deleteInviteMails(): Promise<void> {
    this.previousMailUids.clear();
    await super.deleteInviteMails();
  }
}

/**
 * "Manage Employees" техника A для кейса AA-900808-001.
 * Preconditions через web и IMAP создают тестового флит-менеджера (техник прогона со своим аккаунтом
 * флит-менеджера), который приглашает эмплои прогона в портале флит-менеджера; эмплои регистрируется
 * по письму-приглашению. Затем техник A входит и открывает "Manage Employees" без строки эмплои.
 * Сценарий приглашает эмплои техником A; Cleanup удаляет приглашение ("Delete invite") и письма кейса.
 */
export class FleetEmployeeInvitePage extends PortalSwitchPage {
  /** "Manage Employees" техника A (создаётся в Preconditions). */
  technicianInvite?: CaseTechnicianInvite;

  /**
   * Preconditions: зарегистрированный эмплои тестового флит-менеджера; техник A авторизован
   * и открыл "Manage Employees", где нет эмплои и приглашений с Email эмплои.
   */
  override async prepareCase(): Promise<void> {
    // Окно "EZ LYNK ELD subscription not active" появляется в портале флит-менеджера с задержкой
    // и перекрывает страницу: перед действиями оно закрывается кнопкой "Close".
    await this.page.addLocatorHandler(this.subscriptionModalText, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + portal.buttonClickDelayMs,
      );
      await this.click(this.subscriptionCloseButton);
    });
    const info = test.info();
    this.employeeEmail = data.buildFleetEmployeeEmail(info.repeatEachIndex + info.retry * 100);
    await this.registerFleetEmployee();
    await this.page.context().clearCookies();
    this.technicianInvite = new CaseTechnicianInvite(this.page, this.employeeEmail);
    await this.technicianInvite.prepareCase();
  }

  /**
   * Тестовый флит-менеджер (техник прогона со своим аккаунтом флит-менеджера) приглашает эмплои
   * в портале флит-менеджера; эмплои принимает приглашение по письму с паролем TEST_PASSWORD.
   */
  async registerFleetEmployee(): Promise<void> {
    this.party = data.fleetOwner;
    this.email = await this.selectTechnicianEmail();
    await this.ensureOwnFleetManager();
    await this.confirmEmployeeInvite(await this.sendFleetInvite());
  }

  /**
   * Возвращает "Manage Employees" техника A, подготовленную в Preconditions.
   * @returns Страница техника A.
   */
  get technicianPage(): CaseTechnicianInvite {
    if (!this.technicianInvite) throw new Error('Preconditions техника A не выполнены');
    return this.technicianInvite;
  }

  /**
   * Cleanup: техник A удаляет приглашение эмплои ("Delete invite" → "Delete") и письма эмплои,
   * затем выход и удаление писем подготовки.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (this.technicianInvite) {
        await this.technicianInvite.deleteInvitation();
        await this.technicianInvite.deleteInviteMails();
      }
    } finally {
      await this.cleanUpSession();
    }
  }

  /**
   * Сценарий AA-900808-001: техник A приглашает зарегистрированного эмплои флит-менеджера — окно
   * "INVITE EMPLOYEE", приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetEmployeeInvite({
    fleetEmployeeInvitePage: fleet,
    expectedResult,
  }: FleetEmployeeInviteFixtures): Promise<void> {
    const employees = fleet.technicianPage;
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.filterEmployeesByEmail();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: письма эмплои в ящике.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    if (message) {
      test
        .info()
        .annotations.push({ type: 'invite-mail', description: `Тема: ${message.subject}` });
      await test.info().attach('Текст письма эмплои', { body: text, contentType: 'text/plain' });
    }
    await employees.checkPattern(
      text,
      EMPLOYEE_INVITE.inviteMail.registrationText,
      `Письмо о регистрации эмплои${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary})` : ''}`,
      expectedResult,
    );
  }
}
