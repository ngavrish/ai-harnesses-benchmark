import { test, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { DRIVER_EMPLOYEE_INVITE as data } from '../testdata/driverEmployeeInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';
import { TechBEmployeeInvitePage } from './TechBEmployeeInvitePage.js';

type DriverEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/driverEmployeeInviteFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900811-001.
 * Preconditions входят техником A и открывают "Manage Employees" без приглашения на Email драйвера
 * (строка ищется полем "Search by name, email"); сценарий приглашает драйвера эмплои и проверяет письмо
 * о регистрации по IMAP; Cleanup удаляет приглашение ("Delete invite") и письмо-приглашение.
 */
export class DriverEmployeeInvitePage extends TechBEmployeeInvitePage {
  override readonly employeeEmail = data.buildEmployeeEmail();
  protected override readonly invitee = data.invitee;
  /** Поиск на сервере IMAP по адресу драйвера: общий ящик получает сотни писем в сутки. */
  protected override readonly inviteMailSearchText = this.employeeEmail;

  /** Темы всех писем драйверу из последнего опроса ящика (для диагностики 4.1). */
  private recipientSubjects: string[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Ищет письма о регистрации эмплои драйверу (тема "You were invited to join …")
   * и запоминает темы всех писем драйверу.
   * @returns Найденные письма-приглашения.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    const mails = await EmployeeInvitePage.prototype.findInviteMails.call(this);
    this.recipientSubjects = mails.map((mail) => mail.subject);
    return mails.filter((mail) => data.inviteMail.subject.test(mail.subject));
  }

  /**
   * Сценарий AA-900811-001: приглашение эмплои на Email драйвера — окно "INVITE EMPLOYEE",
   * приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDriverInviteSendsRegistrationMail({
    driverEmployeeInvitePage: employees,
    expectedResult,
  }: DriverEmployeeInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name" "AA-900811", "Last name" "driver", "Email" драйвера.
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: письма для Email драйвера в ящике.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    if (message) {
      test
        .info()
        .annotations.push({ type: 'invite-mail', description: `Тема: ${message.subject}` });
      await test.info().attach('Текст письма драйверу', { body: text, contentType: 'text/plain' });
    }
    await employees.checkPattern(
      text,
      data.inviteMail.registrationText,
      `Письмо о регистрации эмплои драйверу${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary}; темы писем драйверу: ${JSON.stringify(employees.recipientSubjects)})` : ''}`,
      expectedResult,
    );
  }
}
