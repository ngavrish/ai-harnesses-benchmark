import { test, type Locator, type Response } from '@playwright/test';
import { ADMIN_EMAIL_INVITE as data } from '../testdata/adminEmailInvite.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';

type AdminEmailInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/adminEmailInviteFixtures.js').test>[2]
>[0];

/**
 * "Manage Employees" техника A для кейса AA-900806-001: приглашаемый — Email администратора ({{ADMIN_EMAIL}}).
 * Вход, окно "INVITE EMPLOYEE", удаление приглашения и ожидание письма наследуются от EmployeeInvitePage.
 */
export class AdminEmailInvitePage extends EmployeeInvitePage {
  /** Email администратора из окружения. */
  override readonly employeeEmail = data.buildAdminEmail();

  /**
   * Находит подсказку об ошибке у полей окна "INVITE EMPLOYEE".
   * @returns Локатор подсказки.
   */
  get inviteFieldError(): Locator {
    return this.inviteModal.locator('.with-error').first();
  }

  /**
   * Открывает "Manage Employees" и дополнительно ищет строки администратора поиском списка по Email
   * (список постраничный, строка может быть не на первой странице).
   */
  override async openManageEmployees(): Promise<void> {
    await super.openManageEmployees();
    if (this.employeeIds.length > 0) return;
    await test.step(`Прочитать строки приглашаемого в списке [запрос=${base.employeeListRequest.path}]`, async () => {
      const url = new URL(base.employeeListRequest.path, this.page.url());
      url.searchParams.set('skip', '0');
      url.searchParams.set('take', '15');
      url.searchParams.set('query', this.employeeEmail);
      const response = await this.page.request.get(url.href);
      if (!response.ok())
        throw new Error(`GET ${base.employeeListRequest.path}: HTTP ${response.status()}`);
      this.employeeIds = this.collectEmployeeRows(await response.json())
        .filter((row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase())
        .map((row) => String(row.id));
    });
  }

  /** Шаг 2: вводит "First name" "AA-900806", "Last name" "admin" и Email администратора. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Шаг 3: нажимает "Send invitation" и дожидается ответа на приглашение; результат проверяет пункт 3.1.
   * При отказе стенда код ответа и подсказка у поля записываются в аннотацию.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, base.inviteRequest),
    );
    await this.click(this.sendInvitationButton);
    const invite = await response;
    if (invite.ok()) {
      await this.waitFor(this.firstNameInput, 'hidden');
      return;
    }
    await this.waitFor(this.inviteFieldError);
    const hint = (await this.inviteFieldError.innerText()).replace(/\s+/g, ' ').trim();
    test.info().annotations.push({
      type: 'invite-rejected',
      description: `${base.inviteRequest.method} ${base.inviteRequest.path}: HTTP ${invite.status()}; подсказка: ${hint}`,
    });
  }

  /**
   * Сценарий AA-900806-001: приглашение эмплои на Email администратора — окно "INVITE EMPLOYEE",
   * приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAdminEmailInvite({
    adminEmailInvitePage: employees,
    expectedResult,
  }: AdminEmailInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: письма администратору в ящике.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    await employees.checkPattern(
      text,
      base.inviteMail.registrationText,
      `Письмо о регистрации эмплои администратору${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary})` : ''}`,
      expectedResult,
    );
  }
}
