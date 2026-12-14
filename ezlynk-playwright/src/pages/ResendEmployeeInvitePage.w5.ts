import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import type { MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.w5.js';
import { REGISTERED_EMPLOYEE_INVITE as registered } from '../testdata/registeredEmployeeInvite.w5.js';
import { RESEND_EMPLOYEE_INVITE as data } from '../testdata/resendEmployeeInvite.w5.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w5-1.js';

type ResendEmployeeInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/resendEmployeeInviteFixtures.w5.js').test>[2]
>[0];

/** Строка списка эмплои, прочитанная с экрана. */
type ScreenRow = { email: string; status: string };

/**
 * Страница "Manage Employees" техника A для кейса AA-900813-001.
 * Preconditions входят техником A, приглашают эмплои прогона ("Invite employee"), дожидаются первого
 * письма-приглашения и запоминают письма в ящике; сценарий нажимает 3dot строки Pending приглашения,
 * "Resend invite" и ищет второе письмо-приглашение; Cleanup удаляет только своё приглашение
 * ("Delete invite" → "Delete") и письма. Строки читаются с экрана после поиска "Search by name, email",
 * идентификатор строки — из ответа списка, который запросило само приложение.
 */
export class ResendEmployeeInvitePage extends EmployeeInvitePage {
  /** Email приглашаемого прогона. */
  override readonly employeeEmail: string;

  /** Почтовый ключ (папка:UID) первого письма-приглашения. */
  private firstMailKey = '';

  /** Идентификатор строки Pending приглашения прогона. */
  private employeeId = '';

  /** Выполнен ли вход техником A (иначе Cleanup на стенде не нужен). */
  private signedIn = false;

  /** Письма приглашаемого в ящике до шага 1 (папка:UID). */
  private readonly mailsBeforeStep = new Set<string>();

  /**
   * Связывает страницу кейса со страницей техника A и номером повтора.
   * @param page Браузерная страница техника A.
   * @param attempt Номер повтора теста.
   */
  constructor(page: Page, attempt: number) {
    super(page);
    this.employeeEmail = data.buildEmployeeEmail(attempt);
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит пункт удаления открытого меню 3dot строки приглашения ("Delete invite").
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(registered.texts.deleteEmployee).first();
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
   * Находит видимую кнопку модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопок.
   */
  getModalButton(text: RegExp): Locator {
    return this.page.locator('app-modal-responsive app-button:visible').filter({ hasText: text });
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
    if (this.employeeIds.length !== 1)
      throw new Error(`Подготовка: строк приглашения прогона ${this.employeeIds.length}, нужна 1`);
    this.employeeId = this.employeeIds[0] ?? '';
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
    for (const text of [registered.texts.modalOk, registered.texts.modalCancel]) {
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
   * Строит почтовый ключ письма (папка:UID) — по нему письма различаются в ящике.
   * @param mail Письмо.
   * @returns Ключ письма.
   */
  formatMailKey(mail: MailMessage): string {
    return `${mail.folder}:${mail.uid}`;
  }

  /**
   * Читает письма приглашаемого по IMAP, повторяя чтение при сетевом сбое.
   * @returns Письма приглашаемого.
   */
  async readMailsWithRetry(): Promise<MailMessage[]> {
    const errors: string[] = [];
    for (let attempt = 1; attempt <= registered.imapReadAttempts; attempt++) {
      try {
        return await this.findInviteMails();
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
        if (attempt < registered.imapReadAttempts) await delay(data.secondMail.pollIntervalMs);
      }
    }
    throw new Error(`Ящик IMAP недоступен: ${errors.join(' | ')}`);
  }

  /** Preconditions: запоминает письма приглашаемого в ящике перед шагом 1. */
  async rememberMailsBeforeStep(): Promise<void> {
    await test.step(`Прочитать письма приглашаемого в ящике перед шагом 1 [приглашаемый=${data.invitee.firstName}]`, async () => {
      const mails = await this.readMailsWithRetry();
      for (const mail of mails) this.mailsBeforeStep.add(this.formatMailKey(mail));
      test.info().annotations.push({
        type: 'mail-baseline',
        description: `Писем приглашаемому в ящике перед шагом 1: ${mails.length}`,
      });
    });
  }

  /**
   * Ищет письма-приглашения приглашаемому, пришедшие после записи перед шагом 1.
   * @returns Новые письма-приглашения.
   */
  async findNewRegistrationMails(): Promise<MailMessage[]> {
    const mails = await this.findInviteMails();
    return mails.filter(
      (mail) =>
        !this.mailsBeforeStep.has(this.formatMailKey(mail)) &&
        registered.noMail.registrationText.test(this.readMailText(mail)),
    );
  }

  /**
   * Вводит Email прогона в "Search by name, email" открытой "Manage Employees" и дожидается ответа
   * списка, который запросило приложение; запоминает идентификаторы строк прогона из этого ответа.
   */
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
    if (this.employeeIds.length > 0) await this.waitFor(this.employeeRow);
  }

  /**
   * Читает с экрана Email и статус строк списка с адресом прогона.
   * @returns Строки прогона в порядке отображения.
   */
  readOwnScreenRows(): Promise<ScreenRow[]> {
    return this.page.locator('app-table-body-row').evaluateAll(
      (rows, email) =>
        rows
          .map((row) => {
            const cells = row.querySelectorAll('app-table-body-cell');
            const status = row.querySelector('app-dropdown-match .content') ?? cells[2];
            return {
              email: (row.querySelector('.email')?.textContent ?? '').trim().toLowerCase(),
              status: (status?.textContent ?? '').replace(/\s+/g, ' ').trim(),
            };
          })
          .filter((row) => row.email === email),
      this.employeeEmail.toLowerCase(),
    );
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
   * После шага 2: заново открывает "Manage Employees", ищет адрес прогона и читает строки с экрана.
   * @returns Строки прогона на экране и идентификаторы строк из ответа списка приложения.
   */
  async readOwnRowsAgain(): Promise<{ rows: ScreenRow[]; ids: string[] }> {
    await this.openManageEmployees();
    await this.findOwnInvite();
    return { rows: await this.readOwnScreenRows(), ids: [...this.employeeIds] };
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
   * Cleanup: закрывает открытые окна, находит приглашение прогона поиском "Search by name, email"
   * и удаляет только его ("Delete invite" → "Delete"), если идентификатор строки совпадает
   * с созданным этим прогоном.
   */
  async cleanUpCase(): Promise<void> {
    if (!this.signedIn) return;
    if (await this.firstNameInput.isVisible()) await this.closeInviteModals();
    await this.openManageEmployees();
    await this.findOwnInvite();
    if (this.employeeIds.length === 0) return;
    if (this.employeeId && !this.employeeIds.includes(this.employeeId)) return;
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
    const { rows, ids } = await employees.readOwnRowsAgain();
    await employees.checkEqual(
      rows.map((row) => row.status).join(','),
      data.statusPending,
      'Статус единственной строки приглашения на тот же адрес на экране',
      data.expected.resendAccepted,
    );
    await employees.checkEqual(
      ids.join(','),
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
