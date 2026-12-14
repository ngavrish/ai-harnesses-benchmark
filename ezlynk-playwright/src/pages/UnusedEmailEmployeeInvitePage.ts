import { test, type Locator, type Page, type Response } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w7.js';
import { EMPLOYEE_INVITE as inviteData } from '../testdata/employeeInvite.js';
import { UNUSED_EMAIL_EMPLOYEE_INVITE as data } from '../testdata/unusedEmailEmployeeInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w7.js';

type UnusedEmailEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/unusedEmailEmployeeInviteFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900812-001.
 * Список эмплои техника A общий для всех прогонов и выдаётся страницами, поэтому строка приглашаемого
 * ищется полем "Search by name, email"; письма, бывшие в ящике до "Send invitation", не учитываются.
 */
export class UnusedEmailEmployeeInvitePage extends EmployeeInvitePage {
  override readonly employeeEmail: string;

  /** Письма приглашаемому (папка:UID), бывшие в ящике до нажатия "Send invitation". */
  private readonly previousMailKeys = new Set<string>();

  /**
   * Связывает страницу кейса с браузерной страницей техника и строит Email приглашаемого.
   * @param page Браузерная страница теста.
   * @param attempt Номер попытки (repeatEachIndex + retry * 100) для нового адреса в каждом повторе.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.employeeEmail = data.buildEmployeeEmail(attempt);
  }

  /**
   * Находит поле "Search by name, email" списка эмплои.
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /** Открывает "Manage Employees" и оставляет в списке только строки с Email приглашаемого. */
  override async openManageEmployees(): Promise<void> {
    await super.openManageEmployees();
    await this.filterEmployeesByEmail();
  }

  /**
   * Вводит Email приглашаемого в "Search by name, email" и запоминает его строки из ответа списка;
   * повторный поиск сначала очищает поле, чтобы список запросился заново.
   */
  async filterEmployeesByEmail(): Promise<void> {
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) !== '') await this.fill(this.searchInput, '');
    const list = this.page.waitForResponse((r) => this.isEmployeeSearch(r), {
      timeout: data.searchResponseTimeoutMs,
    });
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await test.step(`Дождаться списка эмплои с поиском [приглашаемый=${data.invitee.firstName}]`, async () => {
      await this.readEmployeeList(await list);
    });
  }

  /**
   * Сравнивает ответ со списком эмплои, отфильтрованным по Email приглашаемого ("+" может прийти пробелом).
   * @param response Ответ стенда.
   * @returns true, если это список с поиском по Email приглашаемого.
   */
  isEmployeeSearch(response: Response): boolean {
    const query = new URL(response.url()).searchParams.get('query') ?? '';
    return (
      this.isRequest(response, inviteData.employeeListRequest) &&
      query.replace(/ /g, '+').toLowerCase() === this.employeeEmail.toLowerCase()
    );
  }

  /** Шаг 2: вводит "First name" "AA-900812", "Last name" "new" и Email приглашаемого. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Шаг 3: запоминает письма приглашаемому, нажимает "Send invitation" и дожидается успешного POST
   * приглашения (на стенде бывает дольше 30 с) и закрытия окна.
   */
  override async sendInvitation(): Promise<void> {
    await test.step(`Запомнить письма приглашаемому до приглашения [приглашаемый=${data.invitee.firstName}]`, async () => {
      for (const message of await super.findInviteMails())
        this.previousMailKeys.add(this.formatMailKey(message));
    });
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const response = this.page.waitForResponse((r) => this.isRequest(r, inviteData.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const invite =
      await test.step(`Дождаться ответа приглашения [ожидание_мс=${data.inviteResponseTimeoutMs}]`, () =>
        response);
    await this.checkEqual(
      invite.ok(),
      true,
      `Успешность ${inviteData.inviteRequest.method} ${inviteData.inviteRequest.path}`,
    );
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /**
   * Строит ключ письма: UID уникален только внутри папки.
   * @param message Письмо.
   * @returns Ключ вида <папка>:<UID>.
   */
  formatMailKey(message: MailMessage): string {
    return `${message.folder}:${message.uid}`;
  }

  /**
   * Ищет письма приглашаемому, пришедшие после нажатия "Send invitation".
   * @returns Новые письма приглашаемому.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter(
      (message) => !this.previousMailKeys.has(this.formatMailKey(message)),
    );
  }

  /** Удаляет из ящика все письма приглашаемому, включая бывшие до приглашения. */
  override async deleteInviteMails(): Promise<void> {
    this.previousMailKeys.clear();
    await super.deleteInviteMails();
  }

  /**
   * Сценарий AA-900812-001: приглашение эмплои на незанятый Email — окно "INVITE EMPLOYEE",
   * приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUnusedEmailInviteMail({
    unusedEmailEmployeeInvitePage: employees,
    expectedResult,
  }: UnusedEmailEmployeeInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation"; строка ищется по Email в постраничном списке.
    await employees.sendInvitation();
    await employees.filterEmployeesByEmail();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: письма приглашаемому в ящике.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    if (message) {
      test
        .info()
        .annotations.push({ type: 'invite-mail', description: `Тема: ${message.subject}` });
      await test
        .info()
        .attach('Текст письма приглашаемому', { body: text, contentType: 'text/plain' });
    }
    await employees.checkPattern(
      text,
      inviteData.inviteMail.registrationText,
      `Письмо о регистрации эмплои приглашаемому${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary})` : ''}`,
      expectedResult,
    );
  }
}
