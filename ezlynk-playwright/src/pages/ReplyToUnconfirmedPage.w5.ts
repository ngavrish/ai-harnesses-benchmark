import { test, type Locator, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { REPLY_TO_UNCONFIRMED as data } from '../testdata/replyToUnconfirmed.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w5-1.js';

type ReplyToUnconfirmedFixtures = Parameters<
  Parameters<typeof import('../testdata/replyToUnconfirmedFixtures.w5.js').test>[2]
>[0];

/** Состояние "Send replies to" из GET /api/company/technicianAppInformation. */
type SupportEmailState = {
  email: string;
  supportEmail: string;
  supportEmailToConfirm: string;
};

/**
 * Страницы "Technician App Information" и "Manage Employees" техника A для кейса AA-900785-001
 * и письма кейса в общем ящике IMAP. Вход техником A, переход в "Manage Employees" и удаление
 * приглашения наследуются от EmployeeInvitePage; Email приглашаемого заменён адресом кейса "emp".
 */
export class ReplyToUnconfirmedPage extends EmployeeInvitePage {
  /** Адрес "Send replies to", подтверждаемый в Preconditions ("tech"). */
  readonly techEmail = data.buildCaseEmail('tech');

  /** Новый адрес "Send replies to" шага 1, который не подтверждается ("new"). */
  readonly newEmail = data.buildCaseEmail('new');

  /** Email приглашаемого эмплои ("emp"). */
  override readonly employeeEmail = data.buildCaseEmail('emp');

  /** Исходное состояние "Send replies to" техника A до теста (для возврата в Cleanup). */
  originalState: SupportEmailState | undefined;

  private readonly startedAt = new Date();
  /** UID уже использованных писем подтверждения: следующее подтверждение ждёт новое письмо. */
  private readonly usedConfirmUids = new Set<number>();
  private readonly inbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Находит пункт "Technician App Information" раскрытого меню "Settings".
   * @returns Локатор пункта.
   */
  get appInformationMenuItem(): Locator {
    return this.page.getByRole('link', { name: data.texts.technicianAppInformation, exact: true });
  }

  /**
   * Находит блок "OVERVIEW" страницы Technician App Information.
   * @returns Локатор блока.
   */
  get overviewPanel(): Locator {
    return this.page.locator('app-information app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.texts.overview }),
    });
  }

  /**
   * Находит кнопку 3dot блока "OVERVIEW".
   * @returns Локатор кнопки меню.
   */
  get overviewMenuButton(): Locator {
    return this.overviewPanel.locator('app-panel-action-bar app-context-menu').first();
  }

  /**
   * Находит пункт "Edit information" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get editInformationMenuItem(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.texts.editInformation });
  }

  /**
   * Находит поле "Name displayed" формы редактирования: заполняется после загрузки настроек.
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.page.locator('app-company-edit input[name="name"]');
  }

  /**
   * Находит поле "Send replies to" формы редактирования.
   * @returns Локатор поля.
   */
  get supportEmailInput(): Locator {
    return this.page.locator('app-company-edit input[name="supportEmail"]');
  }

  /**
   * Находит кнопку "Save" формы редактирования.
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.page.locator('app-company-edit app-button.save-button');
  }

  /**
   * Preconditions: вход техником A, запоминание исходного "Send replies to", установка и подтверждение
   * адреса кейса "tech" по письму, стартовая страница "Technician App Information".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    // Чтение состояния открывает "Technician App Information" через меню.
    this.originalState = this.normalizeOriginalState(await this.readSupportEmailState());
    await this.saveSupportEmail(this.techEmail);
    await this.confirmPendingSupportEmail(this.techEmail);
    const state = await this.readSupportEmailState();
    await this.checkEqual(
      state.supportEmail === this.techEmail.toLowerCase(),
      true,
      'Preconditions: "Send replies to" подтверждён адресом кейса tech',
    );
  }

  /**
   * Убирает из исходного состояния остатки прерванных прогонов этого кейса: такой адрес
   * заменяется Email аккаунта (подтверждается сразу), такой неподтверждённый адрес отбрасывается.
   * @param state Состояние до теста.
   * @returns Состояние, к которому вернуть "Send replies to" в Cleanup.
   */
  normalizeOriginalState(state: SupportEmailState): SupportEmailState {
    return {
      email: state.email,
      supportEmail: this.isCaseLeftover(state.supportEmail) ? state.email : state.supportEmail,
      supportEmailToConfirm: this.isCaseLeftover(state.supportEmailToConfirm)
        ? ''
        : state.supportEmailToConfirm,
    };
  }

  /**
   * Определяет адрес, оставшийся от прерванного прогона этого кейса.
   * @param address Адрес "Send replies to".
   * @returns true, если адрес создан кейсом AA-900785.
   */
  isCaseLeftover(address: string): boolean {
    return address.includes('+aa900785-');
  }

  /**
   * Открывает "Technician App Information" через боковое меню и читает подтверждённое и ожидающее
   * подтверждения значения "Send replies to" из ответа GET настроек, который отправляет сама страница.
   * @returns Адреса в нижнем регистре (пустая строка, если значения нет).
   */
  async readSupportEmailState(): Promise<SupportEmailState> {
    type Body = Partial<Record<keyof SupportEmailState, string | null>>;
    let loaded: Promise<{ ok: boolean; body: Body }> | undefined;
    // Ожидание взводится на загруженной странице Customers перед кликом по пункту меню:
    // повторный GET прежней страницы (после Save) теряет тело при переходе.
    await this.openAppInformation(() => {
      loaded = this.page
        .waitForResponse(
          (r: Response) =>
            new URL(r.url()).pathname.toLowerCase() ===
              data.appInformationRequest.path.toLowerCase() && r.request().method() === 'GET',
          { timeout: data.pageLoadTimeoutMs },
        )
        .then(async (r) => ({ ok: r.ok(), body: r.ok() ? ((await r.json()) as Body) : {} }));
      // Ошибка ожидания разбирается ниже, в шаге чтения настроек.
      loaded.catch(() => undefined);
    });
    return test.step(`Прочитать настройки техника [запрос=${data.appInformationRequest.path}]`, async () => {
      const { ok, body } = await (loaded as Promise<{ ok: boolean; body: Body }>);
      await this.checkEqual(ok, true, `Успешность GET ${data.appInformationRequest.path}`);
      return {
        email: (body.email ?? '').trim().toLowerCase(),
        supportEmail: (body.supportEmail ?? '').trim().toLowerCase(),
        supportEmailToConfirm: (body.supportEmailToConfirm ?? '').trim().toLowerCase(),
      };
    });
  }

  /**
   * Открывает "Technician App Information" через боковое меню "Settings" и дожидается блока "OVERVIEW".
   * @param beforeOpen Вызывается перед кликом по пункту меню (взвести ожидание ответа страницы).
   */
  async openAppInformation(beforeOpen?: () => void): Promise<void> {
    await this.openCustomers();
    await this.closeSwitchAppsHint();
    if ((await this.settingsMenu.getAttribute('aria-expanded')) !== 'true')
      await this.click(this.settingsMenu);
    await this.waitForRenderedClickDelay(this.appInformationMenuItem);
    beforeOpen?.();
    await this.click(this.appInformationMenuItem);
    await test.step(`Дождаться страницы [путь=${data.routes.appInformation}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.appInformation, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.waitForRenderedClickDelay(this.overviewMenuButton);
  }

  /**
   * Меню 3dot блока "OVERVIEW" → "Edit information", ввод адреса в "Send replies to" и "Save";
   * дожидается успешного PUT настроек и возврата на страницу Technician App Information.
   * @param address Адрес для поля "Send replies to".
   */
  async saveSupportEmail(address: string): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.overviewMenuButton);
    await this.waitForRenderedClickDelay(this.editInformationMenuItem);
    await this.click(this.editInformationMenuItem);
    await test.step(`Дождаться формы редактирования [путь=${data.routes.appInformationEdit}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.appInformationEdit, {
        timeout: data.pageLoadTimeoutMs,
      });
      // Поля формы заполняются только после загрузки настроек: раньше ввод перезапишется.
      await expect(this.nameInput).not.toHaveValue('', { timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.supportEmailInput, address, { sensitive: true });
    await this.waitForRenderedClickDelay(this.saveButton);
    const saved = this.page.waitForResponse(
      (r: Response) =>
        new URL(r.url()).pathname.toLowerCase() === data.appInformationRequest.path.toLowerCase() &&
        r.request().method() === 'PUT',
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.click(this.saveButton);
    const response = await test.step(`Дождаться сохранения настроек [метод=${'PUT'}]`, () => saved);
    await this.checkEqual(response.ok(), true, `Успешность PUT ${data.appInformationRequest.path}`);
    await test.step(`Дождаться страницы [путь=${data.routes.appInformation}]`, async () => {
      await this.page.waitForURL((url) => url.pathname === data.routes.appInformation, {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Подтверждает адрес по ссылке "Confirm email" из письма "Confirm your Reply To address",
   * если после сохранения он ждёт подтверждения; подтверждённый сразу адрес письма не требует.
   * @param address Сохранённый адрес "Send replies to".
   */
  async confirmPendingSupportEmail(address: string): Promise<void> {
    const state = await this.readSupportEmailState();
    if (state.supportEmailToConfirm !== address.toLowerCase()) return;
    const message = await this.waitForConfirmMail(address);
    const confirmed = this.page.waitForResponse(
      (r: Response) =>
        new URL(r.url()).pathname.toLowerCase() === data.confirmSupportEmailRequest.path &&
        r.request().method() === data.confirmSupportEmailRequest.method,
      { timeout: data.pageLoadTimeoutMs },
    );
    await test.step(`Открыть ссылку письма [кнопка=${data.texts.confirmEmailButton}]`, async () => {
      await this.page.goto(this.readConfirmUrl(message), { timeout: data.pageLoadTimeoutMs });
    });
    const response =
      await test.step(`Дождаться подтверждения адреса [запрос=${data.confirmSupportEmailRequest.path}]`, () =>
        confirmed);
    await this.checkEqual(
      response.ok(),
      true,
      `Успешность ${data.confirmSupportEmailRequest.method} ${data.confirmSupportEmailRequest.path}`,
    );
  }

  /**
   * Опрашивает ящик, пока не придёт новое (ещё не использованное) письмо подтверждения адресу.
   * @param address Адрес "Send replies to".
   * @returns Самое новое письмо подтверждения.
   */
  async waitForConfirmMail(address: string): Promise<MailMessage> {
    return test.step(`Дождаться письма по IMAP [тема=${data.mail.confirmSubject}, ожидание_мс=${data.mail.waitMs}]`, async () => {
      const mails = await this.pollMails(
        () =>
          this.inbox.findMails({
            recipient: address,
            subject: data.mail.confirmSubject,
            since: new Date(this.startedAt.getTime() - data.mail.lookbackMs),
          }),
        (mail) => !this.usedConfirmUids.has(mail.uid),
        `Письмо "${data.mail.confirmSubject}"`,
      );
      const message = [...mails].sort((a, b) => b.uid - a.uid)[0] as MailMessage;
      for (const mail of mails) this.usedConfirmUids.add(mail.uid);
      return message;
    });
  }

  /**
   * Опрашивает ящик по IMAP до появления подходящих писем; сбои IMAP повторяются.
   * @param search Поиск писем.
   * @param accept Отбор подходящих писем.
   * @param label Описание ожидаемого письма для сообщения об ошибке.
   * @returns Подходящие письма (хотя бы одно).
   */
  async pollMails(
    search: () => Promise<MailMessage[]>,
    accept: (mail: MailMessage) => boolean,
    label: string,
  ): Promise<MailMessage[]> {
    let mails: MailMessage[] = [];
    let lastError = '';
    await expect
      .poll(
        async () => {
          try {
            mails = (await search()).filter(accept);
          } catch (error) {
            lastError = String(error);
          }
          return mails.length;
        },
        {
          message: `${label} на адрес кейса (последняя ошибка IMAP: ${lastError || 'нет'})`,
          timeout: data.mail.waitMs,
          intervals: [data.mail.pollIntervalMs],
        },
      )
      .toBeGreaterThan(0);
    return mails;
  }

  /**
   * Достаёт из HTML письма адрес ссылки кнопки "Confirm email" (ссылка идёт через переадресацию рассылки).
   * @param message Письмо подтверждения.
   * @returns Адрес ссылки.
   */
  readConfirmUrl(message: MailMessage): string {
    for (const match of message.html.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const label = (match[3] ?? '').replace(/<[^>]*>/g, ' ');
      if (data.texts.confirmEmailButton.test(label)) return (match[2] ?? '').replace(/&amp;/g, '&');
    }
    throw new Error(`В письме "${data.mail.confirmSubject}" нет ссылки "Confirm email"`);
  }

  /** Шаг 2: вводит "First name", "Last name" и "Email" приглашаемого кейса. */
  async fillCaseInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
  }

  /**
   * Шаг 2: нажимает "Send invitation" и дожидается ответа POST приглашения: он бывает дольше 30 с,
   * а клиент тогда показывает "REQUEST NOT COMPLETED", хотя приглашение создаётся.
   */
  async sendCaseInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const invited = this.page.waitForResponse(
      (r: Response) => this.isRequest(r, data.inviteRequest),
      { timeout: data.inviteTimeoutMs },
    );
    await this.click(this.sendInvitationButton);
    const response =
      await test.step(`Дождаться ответа приглашения [запрос=${data.inviteRequest.path}, мс=${data.inviteTimeoutMs}]`, () =>
        invited);
    await this.checkEqual(
      response.ok(),
      true,
      `Успешность ${data.inviteRequest.method} ${data.inviteRequest.path}`,
    );
  }

  /**
   * Шаг 3: ждёт письмо-приглашение приглашаемому и определяет, какой адрес стоит в Reply-To.
   * @returns Вид адреса Reply-To: прежний подтверждённый, новый неподтверждённый или другой.
   */
  async readInviteReplyToKind(): Promise<string> {
    return test.step(`Прочитать Reply-To письма-приглашения [ожидание_мс=${data.mail.waitMs}]`, async () => {
      const mails = await this.pollMails(
        () =>
          this.inbox.findMails({
            recipient: this.employeeEmail,
            since: new Date(this.startedAt.getTime() - data.mail.lookbackMs),
          }),
        (mail) => data.mail.inviteSubject.test(mail.subject),
        'Письмо-приглашение',
      );
      const message = [...mails].sort((a, b) => b.uid - a.uid)[0] as MailMessage;
      const replyTo = this.parseAddress(message.replyTo);
      const kind =
        replyTo === this.techEmail.toLowerCase()
          ? data.replyToKinds.previous
          : replyTo === this.newEmail.toLowerCase()
            ? data.replyToKinds.unconfirmed
            : data.replyToKinds.other;
      test.info().annotations.push({
        type: 'invite-mail',
        description: `Тема: ${message.subject}; Reply-To: ${kind}`,
      });
      return kind;
    });
  }

  /**
   * Достаёт адрес из заголовка вида "Имя <адрес>" или "адрес".
   * @param header Значение заголовка.
   * @returns Адрес в нижнем регистре.
   */
  parseAddress(header: string): string {
    return (/<([^>]+)>/.exec(header)?.[1] ?? header).trim().toLowerCase();
  }

  /**
   * Cleanup кейса: адрес "tech" снова в "Send replies to" и подтверждён, затем возврат исходного
   * подтверждённого и ожидающего значений техника A и проверка, что состояние восстановлено.
   */
  async restoreSupportEmail(): Promise<void> {
    const original = this.originalState;
    if (!original) return;
    await this.openAppInformation();
    await this.saveSupportEmail(this.techEmail);
    await this.confirmPendingSupportEmail(this.techEmail);
    await this.openAppInformation();
    await this.saveSupportEmail(original.supportEmail);
    await this.confirmPendingSupportEmail(original.supportEmail);
    if (
      original.supportEmailToConfirm &&
      original.supportEmailToConfirm !== original.supportEmail
    ) {
      await this.openAppInformation();
      await this.saveSupportEmail(original.supportEmailToConfirm);
    }
    const state = await this.readSupportEmailState();
    await this.checkEqual(
      state.supportEmail === original.supportEmail &&
        state.supportEmailToConfirm === original.supportEmailToConfirm,
      true,
      'Cleanup: "Send replies to" техника A вернулся к исходному значению',
    );
  }

  /** Cleanup: удаляет из ящика письма на адреса кейса (tech, new, emp); сбои IMAP повторяются. */
  async deleteCaseMails(): Promise<void> {
    await test.step(`Очистить ящик от писем кейса [адресов=${3}]`, async () => {
      let lastError: unknown;
      for (let attempt = 1; attempt <= data.mail.deleteAttempts; attempt++) {
        try {
          for (const recipient of [this.techEmail, this.newEmail, this.employeeEmail])
            await this.inbox.deleteMails(
              await this.inbox.findMails({
                recipient,
                since: new Date(this.startedAt.getTime() - data.mail.lookbackMs),
              }),
            );
          return;
        } catch (error) {
          lastError = error;
        }
      }
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Письма кейса не удалены: ${String(lastError)}`,
      });
    });
  }

  /**
   * Сценарий AA-900785-001: новый "Send replies to" сохранён без подтверждения, эмплои приглашён,
   * в письме-приглашении Reply-To — прежний подтверждённый адрес, а не новый.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplyToKeepsConfirmedAddress({
    replyToUnconfirmedPage: settings,
    expectedResult,
  }: ReplyToUnconfirmedFixtures): Promise<void> {
    // Шаг 1: "Edit information" → новый адрес в "Send replies to" → "Save", без подтверждения.
    await settings.saveSupportEmail(settings.newEmail);
    const state = await settings.readSupportEmailState();
    await settings.checkEqual(
      state.supportEmail === settings.techEmail.toLowerCase() &&
        state.supportEmailToConfirm === settings.newEmail.toLowerCase(),
      true,
      'Шаг 1: новый адрес ждёт подтверждения, подтверждён прежний',
    );
    // Шаг 2: "Manage Employees" → "Invite employee" → данные эмплои → "Send invitation".
    await settings.openManageEmployees();
    await settings.openInviteModal();
    await settings.fillCaseInvitee();
    await settings.sendCaseInvitation();
    // Шаг 3: письмо-приглашение и его Reply-To.
    const replyToKind = await settings.readInviteReplyToKind();
    await settings.checkEqual(
      replyToKind,
      data.replyToKinds.previous,
      '3.1 Адрес в Reply-To письма-приглашения',
      expectedResult,
    );
  }
}
