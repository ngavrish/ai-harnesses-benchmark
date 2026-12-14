import { test, type Locator, type Page, type Response } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { TECH_B_EMPLOYEE_INVITE as data } from '../testdata/techBEmployeeInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';

type TechBEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/techBEmployeeInviteFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900807-001.
 * Preconditions входят техником A и открывают "Manage Employees" без приглашения на Email техника B;
 * сценарий приглашает техника B эмплои и проверяет письмо о регистрации по IMAP; Cleanup удаляет приглашение
 * ("Delete invite") и письмо из ящика техника B.
 */
export class TechBEmployeeInvitePage extends EmployeeInvitePage {
  override readonly employeeEmail = data.buildEmployeeEmail();
  protected override readonly invitee = data.invitee;
  protected override readonly inviteMailSearchText = data.inviteMail.searchText;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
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
   * Открывает "Manage Employees" и ищет строку техника B полем "Search by name, email"
   * (список постраничный, чужие эмплои могут вытеснить строку со страницы).
   */
  override async openManageEmployees(): Promise<void> {
    await super.openManageEmployees();
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) === this.employeeEmail) return;
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, base.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.searchParam) === this.employeeEmail,
    );
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
  }

  /**
   * Ищет письма о регистрации эмплои технику B: тема "You were invited to join …";
   * остальные письма техника B не учитываются.
   * @returns Найденные письма-приглашения.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter((mail) =>
      data.inviteMail.subject.test(mail.subject),
    );
  }

  /**
   * Сценарий AA-900807-001: приглашение эмплои на Email техника B — окно "INVITE EMPLOYEE",
   * приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechBInviteSendsRegistrationMail({
    techBEmployeeInvitePage: employees,
    expectedResult,
  }: TechBEmployeeInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name" "AA-900807", "Last name" "tech", "Email" техника B.
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: ящик техника B.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    if (message) {
      test
        .info()
        .annotations.push({ type: 'invite-mail', description: `Тема: ${message.subject}` });
      await test.info().attach('Текст письма технику B', { body: text, contentType: 'text/plain' });
    }
    await employees.checkPattern(
      text,
      data.inviteMail.registrationText,
      `Письмо о регистрации эмплои технику B${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary})` : ''}`,
      expectedResult,
    );
  }
}
