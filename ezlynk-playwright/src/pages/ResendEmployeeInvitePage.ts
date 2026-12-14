import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import type { MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { REGISTERED_EMPLOYEE_INVITE as registered } from '../testdata/registeredEmployeeInvite.js';
import { RESEND_EMPLOYEE_INVITE as data } from '../testdata/resendEmployeeInvite.js';
import { RegisteredEmployeeInvitePage } from './RegisteredEmployeeInvitePage.js';

type ResendEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/resendEmployeeInviteFixtures.js').test>[2]
>[0];

/**
 * Страница "Manage Employees" техника A для кейса AA-900813-001.
 * Preconditions входят техником A, приглашают эмплои прогона ("Invite employee"), дожидаются первого
 * письма-приглашения и запоминают письма в ящике; сценарий нажимает 3dot строки Pending приглашения,
 * "Resend invite" и ищет второе письмо-приглашение; Cleanup удаляет приглашение ("Delete invite" → "Delete")
 * и письма. Поиск строки, чтение списка и удаление приглашения взяты у страницы кейса AA-900805-001.
 */
export class ResendEmployeeInvitePage extends RegisteredEmployeeInvitePage {
  /** Email приглашаемого прогона. */
  override readonly employeeEmail: string;

  /** Почтовый ключ (папка:UID) первого письма-приглашения. */
  private firstMailKey = '';

  /** Идентификатор строки Pending приглашения прогона. */
  private employeeId = '';

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private signedIn = false;

  /**
   * Связывает страницу кейса со страницей техника A и номером повтора.
   * @param page Браузерная страница техника A (эмплои в кейсе не регистрируется).
   * @param attempt Номер повтора теста.
   */
  constructor(page: Page, attempt: number) {
    super(page, page, attempt);
    this.employeeEmail = data.buildEmployeeEmail(attempt);
  }

  /**
   * Находит пункт "Resend invite" открытого меню 3dot строки приглашения.
   * @returns Локатор пункта меню.
   */
  get resendInviteMenuItem(): Locator {
    return this.employeeRow
      .locator('app-context-menu app-context-menu-item')
      .filter({ hasText: data.texts.resendInvite });
  }

  /**
   * Preconditions: техник A авторизован, открыта "Manage Employees", у техника Pending приглашение
   * эмплои прогона ("First name" "AA-900813", "Last name" "pending"), первое письмо-приглашение в ящике;
   * строка приглашения найдена поиском "Search by name, email" (список постраничный).
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    await this.openManageEmployees();
    await this.openInviteModal();
    await this.fillInvitee();
    await this.submitPreparationInvitation();
    const first = await this.waitForInviteMail();
    if (!first)
      throw new Error(`Подготовка: первое письмо-приглашение не пришло: ${this.mailPollSummary}`);
    this.firstMailKey = this.formatMailKey(first);
    await this.rememberMailsBeforeStep();
    await this.findOwnInvite();
  }

  /** Подготовка: вводит "First name" "AA-900813", "Last name" "pending" и Email приглашаемого. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
  }

  /**
   * Подготовка: нажимает "Send invitation", ждёт успешного ответа POST приглашения с запасом
   * (он бывает дольше 30 с) и закрывает оставшиеся окна.
   */
  override async submitPreparationInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse((r) => this.isRequest(r, base.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа приглашения подготовки [приглашаемый=${data.invitee.firstName}]`, () =>
        invited);
    if (!response.ok())
      throw new Error(`Подготовка: приглашение отклонено: HTTP ${response.status()}`);
    await this.closeInviteModals();
  }

  /**
   * Строит почтовый ключ письма (папка:UID) — по нему письма различаются в ящике.
   * @param mail Письмо.
   * @returns Ключ письма.
   */
  formatMailKey(mail: MailMessage): string {
    return `${mail.folder}:${mail.uid}`;
  }

  /** Подготовка: находит строку приглашения прогона поиском по Email и запоминает её идентификатор. */
  async findOwnInvite(): Promise<void> {
    await this.waitFor(this.searchInput);
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, base.employeeListRequest) &&
        new URL(r.url()).searchParams.get(registered.params.query) === this.employeeEmail,
    );
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
    if (this.employeeIds.length !== 1)
      throw new Error(`Подготовка: строк приглашения прогона ${this.employeeIds.length}, нужна 1`);
    this.employeeId = this.employeeIds[0] ?? '';
    await this.waitFor(this.employeeRow);
  }

  /** Шаг 1: наводит курсор на строку Pending приглашения (3dot виден при наведении) и нажимает 3dot. */
  async openRowMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.hover(this.employeeRow);
    await this.waitForRenderedClickDelay(this.employeeRowMenu);
    await this.click(this.employeeRowMenu);
  }

  /**
   * Шаг 2: выбирает "Resend invite" и дожидается ответа повторной отправки.
   * @returns Ответ POST повторной отправки приглашения.
   */
  async resendInvite(): Promise<Response> {
    await this.waitForRenderedClickDelay(this.resendInviteMenuItem);
    const resent = this.page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname
          .toLowerCase()
          .startsWith(data.resendRequest.pathPrefix.toLowerCase()) &&
        r.request().method() === data.resendRequest.method,
      { timeout: data.resendResponseTimeoutMs },
    );
    await this.click(this.resendInviteMenuItem);
    return test.step(`Дождаться ответа повторной отправки [приглашаемый=${data.invitee.firstName}]`, () =>
      resent);
  }

  /**
   * Шаг 3: опрашивает ящик по IMAP, пока не придёт новое письмо-приглашение приглашаемому
   * (его нет среди писем до шага 1); сбои IMAP учитываются.
   * @returns Новые письма-приглашения (пустой список, если за время ожидания их нет).
   */
  async waitForSecondInviteMail(): Promise<MailMessage[]> {
    return test.step(`Дождаться второго письма по IMAP [приглашаемый=${data.invitee.firstName}, ожидание_мс=${data.secondMail.waitMs}]`, async () => {
      const deadline = Date.now() + data.secondMail.waitMs;
      const errors: string[] = [];
      let polls = 0;
      let successful = 0;
      let found: MailMessage[] = [];
      while (found.length === 0 && Date.now() < deadline) {
        polls++;
        try {
          found = await this.findNewRegistrationMails();
          successful++;
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
        if (found.length === 0 && Date.now() < deadline)
          await delay(data.secondMail.pollIntervalMs);
      }
      test.info().annotations.push({
        type: 'imap',
        description: `Опросов ${polls}, успешных ${successful}, ошибок IMAP ${errors.length}; новых писем-приглашений: ${found.length}${found.length ? ` (${found.map((m) => m.subject).join(' | ')})` : ''}`,
      });
      if (successful === 0) throw new Error(`Ящик IMAP недоступен: ${errors.at(-1) ?? ''}`);
      return found;
    });
  }

  /**
   * Cleanup: закрывает открытое меню/окна, находит приглашение прогона поиском "Search by name, email"
   * и удаляет его ("Delete invite" → "Delete" в окне "DELETE THIS EMPLOYEE?").
   */
  override async cleanUpCase(): Promise<void> {
    if (!this.signedIn) return;
    if (await this.firstNameInput.isVisible()) await this.closeInviteModals();
    await this.openManageEmployees();
    await this.waitFor(this.searchInput);
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, base.employeeListRequest) &&
        new URL(r.url()).searchParams.get(registered.params.query) === this.employeeEmail,
    );
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
    if (this.employeeIds.length === 0) return;
    await this.hover(this.employeeRow);
    await this.deleteInvite();
    await this.waitFor(this.employeeRow, 'detached');
  }

  /**
   * Сценарий AA-900813-001: 3dot строки Pending приглашения → "Resend invite" → второе письмо-приглашение
   * на тот же адрес.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkResendInvite({
    resendEmployeeInvitePage: employees,
    expectedResult,
  }: ResendEmployeeInviteFixtures): Promise<void> {
    // Шаг 1: 3dot в строке Pending приглашения.
    await employees.openRowMenu();
    await employees.checkVisibility(
      employees.resendInviteMenuItem,
      data.expected.resendOptionShown,
    );
    // Шаг 2: "Resend invite".
    const response = await employees.resendInvite();
    await employees.checkEqual(
      response.ok(),
      true,
      `Успешность ${data.resendRequest.method} ${data.resendRequest.pathPrefix}{id}`,
      data.expected.resendAccepted,
    );
    await employees.checkEqual(
      new URL(response.url()).pathname.toLowerCase(),
      `${data.resendRequest.pathPrefix}${employees.employeeId}`.toLowerCase(),
      'Путь повторной отправки с идентификатором строки приглашения',
      data.expected.resendAccepted,
    );
    const rows = await employees.readOwnRows();
    await employees.checkEqual(
      rows.map((row) => row.status).join(','),
      data.statusPending,
      'Статус единственной строки приглашения на тот же адрес',
      data.expected.resendAccepted,
    );
    await employees.checkEqual(
      String(rows[0]?.id),
      employees.employeeId,
      'Идентификатор строки приглашения на тот же адрес',
      data.expected.resendAccepted,
    );
    // Шаг 3: письма-приглашения в ящике.
    const mails = await employees.waitForSecondInviteMail();
    await employees.checkMinimum(
      mails.length,
      1,
      'Число новых писем-приглашений приглашаемому',
      expectedResult,
    );
    const second = mails[0];
    if (second)
      await test.info().attach('Текст второго письма-приглашения', {
        body: employees.readMailText(second),
        contentType: 'text/plain',
      });
    await employees.checkEqual(
      second ? employees.formatMailKey(second) !== employees.firstMailKey : false,
      true,
      'Второе письмо-приглашение отличается от первого',
      expectedResult,
    );
  }
}
