import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w7.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { OWN_EMAIL_EMPLOYEE_INVITE as data } from '../testdata/ownEmailEmployeeInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w7.js';

type OwnEmailEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/ownEmailEmployeeInviteFixtures.js').test>[2]
>[0];

/** Строка списка эмплои. */
type EmployeeListRow = { id?: number | string; email?: string };

/**
 * Страница "Manage Employees" техника A для кейса AA-900804-001.
 * Preconditions входят техником A, открывают "Manage Employees" через "Settings" и запоминают письма
 * о регистрации на Email техника A в ящике; сценарий приглашает Email самого техника A и проверяет
 * ошибку валидации и отсутствие нового письма; Cleanup закрывает окно кнопкой "Cancel".
 */
export class OwnEmailEmployeeInvitePage extends EmployeeInvitePage {
  /** Email текущего техника A ({{TECH_A_EMAIL}}). */
  override readonly employeeEmail = base.readEnv(data.technicianEmailEnv);

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private loggedIn = false;

  /** Строки эмплои с Email техника A до шага 1 (их Cleanup не трогает). */
  private readonly rowsBeforeStep = new Set<string>();

  /** Письма о регистрации на Email техника A в ящике до шага 1 (папка:UID). */
  private readonly mailsBeforeStep = new Set<string>();

  /** Начало поиска писем по IMAP (за сутки до шага 1: критерий SINCE — по дате). */
  private mailsSince = new Date();

  private readonly inbox = new ImapInbox({
    host: base.readEnv('MAIL_IMAP_HOST'),
    user: base.readEnv('MAIL_IMAP_USER'),
    password: base.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Находит значок ошибки валидации у поля "Email" окна "INVITE EMPLOYEE".
   * @returns Локатор значка.
   */
  get emailErrorIcon(): Locator {
    return this.emailFormControl.locator('app-field-error-handler app-tip-icon').first();
  }

  /**
   * Находит текст подсказки ошибки валидации поля "Email" (виден при наведении на значок).
   * @returns Локатор текста подсказки.
   */
  get emailErrorHint(): Locator {
    return this.emailFormControl
      .locator('app-field-error-handler app-tip-content .content-inner')
      .first();
  }

  /**
   * Находит контейнер поля "Email" окна "INVITE EMPLOYEE".
   * @returns Локатор контейнера.
   */
  get emailFormControl(): Locator {
    return this.inviteModal
      .locator('app-form-control')
      .filter({ has: this.page.locator('input[name="email"]') });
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
   * Preconditions: техник A авторизован, открыта "Manage Employees" (боковое меню → "Settings" →
   * "Manage Employees"); перед шагом 1 запомнены письма о регистрации на Email техника A в ящике.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    for (const row of await this.readOwnRows()) this.rowsBeforeStep.add(String(row.id));
    await this.rememberMailsBeforeStep();
    await this.openManageEmployees();
  }

  /**
   * Читает строки эмплои с Email техника A через запрос списка с поиском по Email (список постраничный).
   * @returns Строки эмплои с Email техника A.
   */
  async readOwnRows(): Promise<EmployeeListRow[]> {
    const url = new URL(base.employeeListRequest.path, this.page.url());
    url.searchParams.set(data.params.skip, '0');
    url.searchParams.set(data.params.take, '15');
    url.searchParams.set(data.params.query, this.employeeEmail);
    const response = await this.page.request.get(url.href);
    if (!response.ok())
      throw new Error(`GET ${base.employeeListRequest.path}: HTTP ${response.status()}`);
    return this.collectEmployeeRows(await response.json()).filter(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
  }

  /**
   * Ищет письма о регистрации эмплои, адресованные ровно на Email техника A (без plus-адресов).
   * @returns Письма о регистрации.
   */
  async findRegistrationMails(): Promise<MailMessage[]> {
    const mails = await this.inbox.findMails({
      recipient: this.employeeEmail.toLowerCase(),
      since: this.mailsSince,
      subjectPattern: data.noMail.subjectPattern,
      exactTo: true,
    });
    return mails.filter((mail) => data.noMail.registrationText.test(this.readMailText(mail)));
  }

  /**
   * Читает письма о регистрации по IMAP, повторяя чтение при сетевом сбое.
   * @returns Письма о регистрации на Email техника A.
   */
  async readMailsWithRetry(): Promise<MailMessage[]> {
    const errors: string[] = [];
    for (let attempt = 1; attempt <= data.imapReadAttempts; attempt++) {
      try {
        return await this.findRegistrationMails();
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        if (attempt < data.imapReadAttempts) await delay(data.noMail.pollIntervalMs);
      }
    }
    throw new Error(`Ящик IMAP недоступен: ${errors.join(' | ')}`);
  }

  /** Preconditions: запоминает письма о регистрации на Email техника A перед шагом 1. */
  async rememberMailsBeforeStep(): Promise<void> {
    await test.step(`Прочитать письма в ящике техника перед шагом 1 [адресат=${data.technicianEmailEnv}]`, async () => {
      this.mailsSince = new Date(Date.now() - data.noMail.lookbackMs);
      const mails = await this.readMailsWithRetry();
      for (const mail of mails) this.mailsBeforeStep.add(`${mail.folder}:${mail.uid}`);
      test.info().annotations.push({
        type: 'mail-baseline',
        description: `Писем о регистрации на Email техника A в ящике перед шагом 1: ${mails.length}; последнее: ${mails.at(-1)?.subject ?? 'нет'}`,
      });
    });
  }

  /** Шаг 2: вводит "First name" "AA-900804", "Last name" "employee" и Email техника A. */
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
   * Пункт 3.2: опрашивает ящик по IMAP заданное время и считает новые письма о регистрации на Email
   * техника A; опрос прекращается, как только такое письмо найдено.
   * @returns Число новых писем о регистрации.
   */
  async countRegistrationMailsAfterInvite(): Promise<number> {
    return test.step(`Дождаться окончания ожидания письма по IMAP [адресат=${data.technicianEmailEnv}, ожидание_мс=${data.noMail.waitMs}]`, async () => {
      const deadline = Date.now() + data.noMail.waitMs;
      const errors: string[] = [];
      let polls = 0;
      let successful = 0;
      let found: MailMessage[] = [];
      while (found.length === 0 && Date.now() < deadline) {
        polls++;
        try {
          found = (await this.findRegistrationMails()).filter(
            (mail) => !this.mailsBeforeStep.has(`${mail.folder}:${mail.uid}`),
          );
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
   * Cleanup: закрывает окно "INVITE EMPLOYEE" кнопкой "Cancel". Если стенд всё же создал приглашение
   * на Email техника A (строки не было до шага 1), удаляет его ("Delete invite" → "Delete").
   */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (await this.firstNameInput.isVisible()) await this.closeInviteModals();
    const created = (await this.readOwnRows()).filter(
      (row) => !this.rowsBeforeStep.has(String(row.id)),
    );
    if (created.length === 0) return;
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
   * Сценарий AA-900804-001: приглашение на Email текущего техника — окно "INVITE EMPLOYEE",
   * ошибка валидации после "Send invitation" и отсутствие письма о регистрации в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOwnEmailInviteRejected({
    ownEmailEmployeeInvitePage: employees,
    expectedResult,
  }: OwnEmailEmployeeInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.emailErrorIcon, data.expected.validationError);
    await employees.checkClass(
      employees.emailInput,
      data.texts.fieldErrorClass,
      data.expected.validationError,
    );
    await employees.hover(employees.emailErrorIcon);
    await employees.checkVisibility(employees.emailErrorHint, data.expected.validationError);
    await employees.checkText(
      employees.emailErrorHint,
      data.texts.anyErrorText,
      data.expected.validationError,
    );
    const mails = await employees.countRegistrationMailsAfterInvite();
    await employees.checkEqual(
      mails,
      0,
      'Число новых писем о регистрации на Email техника A в ящике',
      expectedResult,
    );
  }
}
