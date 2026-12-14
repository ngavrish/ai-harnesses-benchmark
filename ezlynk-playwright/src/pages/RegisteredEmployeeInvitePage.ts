import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import type { MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { REGISTERED_EMPLOYEE_INVITE as data } from '../testdata/registeredEmployeeInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w5.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.w5.js';

type RegisteredEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/registeredEmployeeInviteFixtures.js').test>[2]
>[0];

/** Строка списка эмплои со статусом. */
type EmployeeStatusRow = { id?: number | string; email?: string; status?: string };

/**
 * Страница "Manage Employees" техника A для кейса AA-900805-001.
 * Preconditions входят техником A, приглашают эмплои прогона, эмплои в отдельном браузере принимает
 * приглашение по письму (статус "Active"), запоминаются письма в ящике; сценарий приглашает тот же Email
 * повторно и проверяет ошибку валидации и отсутствие письма о регистрации; Cleanup закрывает окно
 * ("Cancel"), удаляет эмплои прогона ("Delete employee" → "Delete") и его письма.
 */
export class RegisteredEmployeeInvitePage extends EmployeeInvitePage {
  /** Email эмплои прогона. */
  override readonly employeeEmail: string;

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /** Письма эмплои в ящике до шага 1 (папка:UID). */
  private readonly mailsBeforeStep = new Set<string>();

  /**
   * Связывает страницу кейса со страницей техника A, страницей эмплои и номером повтора.
   * @param page Браузерная страница техника A.
   * @param employeePage Страница отдельного браузера, в котором эмплои принимает приглашение.
   * @param attempt Номер повтора теста.
   */
  constructor(
    page: Page,
    private readonly employeePage: Page,
    attempt: number,
  ) {
    super(page);
    this.employeeEmail = data.buildEmployeeEmail(attempt);
  }

  /**
   * Находит значок ошибки валидации у поля "Email" окна "INVITE EMPLOYEE".
   * @returns Локатор значка.
   */
  get emailErrorIcon(): Locator {
    return this.inviteModal
      .locator('app-form-control')
      .filter({ has: this.page.locator('input[name="email"]') })
      .locator('app-field-error-handler app-tip-icon')
      .first();
  }

  /**
   * Находит подсказку ошибки валидации "This email is already taken" (видна при наведении на значок).
   * @returns Локатор подсказки.
   */
  get emailErrorHint(): Locator {
    return this.inviteModal
      .locator('app-field-error-handler app-tip-content')
      .getByText(data.texts.emailTaken)
      .first();
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит пункт удаления открытого меню 3dot: "Delete invite" у ожидающего, "Delete employee" у активного.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /**
   * Находит видимую кнопку модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопок.
   */
  getModalButton(text: RegExp): Locator {
    return this.page.locator('app-modal-responsive app-button:visible').filter({ hasText: text });
  }

  /**
   * Preconditions: техник A авторизован, открыта "Manage Employees", эмплои прогона зарегистрирован
   * по приглашению и имеет статус "Active"; письма эмплои в ящике запомнены до шага 1.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.openManageEmployees();
    await this.openInviteModal();
    await this.fillInvitee();
    await this.submitPreparationInvitation();
    const message = await this.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${this.mailPollSummary}`);
    const account = new CaseEmployeeAccount(this.employeePage, base.readEnv('WEB_BASE_URL'));
    await account.confirmInvite(account.readInviteUrl(message), this.employeeEmail);
    await this.waitForActiveStatus();
    await this.openManageEmployees();
    await this.rememberMailsBeforeStep();
  }

  /**
   * Подготовка: нажимает "Send invitation", ждёт успешного ответа POST приглашения с запасом
   * (он бывает дольше 30 с) и закрывает оставшиеся окна.
   */
  async submitPreparationInvitation(): Promise<void> {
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

  /** Закрывает окно ошибки долгого запроса ("OK") и окно приглашения ("Cancel"), если они открыты. */
  async closeInviteModals(): Promise<void> {
    for (const text of [data.texts.modalOk, data.texts.modalCancel]) {
      if (!(await this.firstNameInput.isVisible())) return;
      const button = this.getModalButton(text).first();
      if (await button.isVisible()) {
        await this.waitForRenderedClickDelay(button);
        await this.click(button);
      }
    }
    await this.waitFor(this.firstNameInput, 'hidden');
  }

  /**
   * Читает строки эмплои прогона через запрос списка с поиском по Email (список постраничный).
   * @returns Строки эмплои прогона со статусом.
   */
  async readOwnRows(): Promise<EmployeeStatusRow[]> {
    const url = new URL(base.employeeListRequest.path, this.page.url());
    url.searchParams.set(data.params.skip, '0');
    url.searchParams.set(data.params.take, '15');
    url.searchParams.set(data.params.query, this.employeeEmail);
    const response = await this.page.request.get(url.href);
    if (!response.ok())
      throw new Error(`GET ${base.employeeListRequest.path}: HTTP ${response.status()}`);
    return (this.collectEmployeeRows(await response.json()) as EmployeeStatusRow[]).filter(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
  }

  /** Подготовка: дожидается статуса "Active" у эмплои прогона в списке техника A. */
  async waitForActiveStatus(): Promise<void> {
    await test.step(`Дождаться статуса эмплои [статус=${data.statusActive}, ожидание_мс=${data.activeStatusTimeoutMs}]`, async () => {
      await expect
        .poll(async () => (await this.readOwnRows()).map((row) => row.status).join(','), {
          timeout: data.activeStatusTimeoutMs,
        })
        .toBe(data.statusActive);
    });
  }

  /**
   * Ищет письма эмплои прогона о регистрации (приглашения), пришедшие после записи перед шагом 1.
   * @returns Новые письма о регистрации.
   */
  async findNewRegistrationMails(): Promise<MailMessage[]> {
    const mails = await this.findInviteMails();
    return mails.filter(
      (mail) =>
        !this.mailsBeforeStep.has(`${mail.folder}:${mail.uid}`) &&
        data.noMail.registrationText.test(this.readMailText(mail)),
    );
  }

  /**
   * Читает письма эмплои прогона по IMAP, повторяя чтение при сетевом сбое.
   * @returns Письма эмплои прогона.
   */
  async readMailsWithRetry(): Promise<MailMessage[]> {
    const errors: string[] = [];
    for (let attempt = 1; attempt <= data.imapReadAttempts; attempt++) {
      try {
        return await this.findInviteMails();
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        if (attempt < data.imapReadAttempts) await delay(data.noMail.pollIntervalMs);
      }
    }
    throw new Error(`Ящик IMAP недоступен: ${errors.join(' | ')}`);
  }

  /** Preconditions: запоминает письма эмплои прогона в ящике перед шагом 1 (время последнего письма). */
  async rememberMailsBeforeStep(): Promise<void> {
    await test.step(`Прочитать письма эмплои в ящике перед шагом 1 [приглашаемый=${data.invitee.firstName}]`, async () => {
      const mails = await this.readMailsWithRetry();
      for (const mail of mails) this.mailsBeforeStep.add(`${mail.folder}:${mail.uid}`);
      test.info().annotations.push({
        type: 'mail-baseline',
        description: `Писем эмплои в ящике перед шагом 1: ${mails.length}`,
      });
    });
  }

  /** Шаг 2: вводит "First name" "AA-900805", "Last name" "employee" и Email эмплои. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Шаг 3: нажимает "Send invitation" и дожидается ответа на приглашение; результат проверяют пункты 3.1
   * и 3.2. Код ответа записывается в аннотацию.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse((r) => this.isRequest(r, base.inviteRequest), {
      timeout: data.inviteResponseTimeoutMs,
    });
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа приглашения [приглашаемый=${data.invitee.firstName}]`, () =>
        invited);
    test.info().annotations.push({
      type: 'invite-response',
      description: `${base.inviteRequest.method} ${base.inviteRequest.path}: HTTP ${response.status()}`,
    });
  }

  /**
   * Пункт 3.2: опрашивает ящик по IMAP заданное время и считает новые письма о регистрации эмплои;
   * опрос прекращается, как только такое письмо найдено.
   * @returns Число новых писем о регистрации.
   */
  async countRegistrationMailsAfterInvite(): Promise<number> {
    return test.step(`Дождаться окончания ожидания письма по IMAP [приглашаемый=${data.invitee.firstName}, ожидание_мс=${data.noMail.waitMs}]`, async () => {
      const deadline = Date.now() + data.noMail.waitMs;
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
        if (found.length === 0 && Date.now() < deadline) await delay(data.noMail.pollIntervalMs);
      }
      test.info().annotations.push({
        type: 'imap',
        description: `Опросов ${polls}, успешных ${successful}, ошибок IMAP ${errors.length}; новых писем о регистрации: ${found.length}${found.length ? ` (${found.map((m) => m.subject).join(' | ')})` : ''}`,
      });
      if (successful === 0) throw new Error(`Ящик IMAP недоступен: ${errors.at(-1) ?? ''}`);
      return found.length;
    });
  }

  /**
   * Cleanup: закрывает окно "INVITE EMPLOYEE" кнопкой "Cancel", находит эмплои прогона поиском
   * "Search by name, email" и удаляет его ("Delete employee"/"Delete invite" → "Delete").
   */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (await this.firstNameInput.isVisible()) await this.closeInviteModals();
    await this.openManageEmployees();
    await this.waitFor(this.searchInput);
    const list = this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, base.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.params.query) === this.employeeEmail,
    );
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
    if (this.employeeIds.length === 0) return;
    await this.deleteInvite();
    await this.waitFor(this.employeeRow, 'detached');
  }

  /**
   * Сценарий AA-900805-001: приглашение на Email зарегистрированного Active эмплои — окно "INVITE EMPLOYEE",
   * ошибка валидации после "Send invitation" и отсутствие письма о регистрации в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRegisteredEmployeeInvite({
    registeredEmployeeInvitePage: employees,
    expectedResult,
  }: RegisteredEmployeeInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.emailErrorIcon, data.expected.validationError);
    await employees.hover(employees.emailErrorIcon);
    await employees.checkVisibility(employees.emailErrorHint, data.expected.validationError);
    await employees.checkClass(
      employees.emailInput,
      data.texts.fieldErrorClass,
      data.expected.validationError,
    );
    const mails = await employees.countRegistrationMailsAfterInvite();
    await employees.checkEqual(
      mails,
      0,
      'Число новых писем о регистрации эмплои в ящике',
      expectedResult,
    );
  }
}
