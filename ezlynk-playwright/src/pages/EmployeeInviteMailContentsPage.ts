import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w7.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EMPLOYEE_INVITE_MAIL_CONTENTS as data } from '../testdata/employeeInviteMailContents.js';
import { expect } from '../ui/failureEvidence.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w7.js';

type EmployeeInviteMailContentsFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInviteMailContentsFixtures.js').test>[2]
>[0];

/**
 * Экранирует текст для вставки в регулярное выражение; пробелы допускают любой пробельный разрыв.
 * @param text Исходный текст.
 * @returns Фрагмент регулярного выражения.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
}

/**
 * Страница "Manage Employees" техника кейса AA-900103-001, письмо-приглашение эмплои и страница
 * регистрации эмплои по ссылке из письма. Preconditions: подтверждённый логин техника (регистрация
 * и письмо "Confirm your EZ LYNK login" по IMAP), "Access now" в блоке TECHNICIAN, форма
 * "Fill in to complete the registration" с "Contact phone", включённый "Display phone in emails".
 * Наследует вход, регистрацию и подтверждение логина от GuestTechnicianRegistrationPage.
 */
export class EmployeeInviteMailContentsPage extends GuestTechnicianRegistrationPage {
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /** Email приглашаемого эмплои (метка прогона и повтора). */
  inviteeEmail = '';

  private invitationSentAt = new Date();

  /** Контекст браузера приглашённого: в нём открывается ссылка из письма (шаг 5). */
  private inviteeContext?: BrowserContext;

  /**
   * Создаёт страницу кейса с браузером для отдельной сессии приглашённого.
   * @param page Страница техника.
   * @param baseUrl Адрес стенда (WEB_BASE_URL).
   * @param browser Браузер для отдельной сессии приглашённого.
   */
  constructor(
    page: Page,
    baseUrl: string,
    private readonly browser: Browser,
  ) {
    super(page, baseUrl);
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она перекрывает кнопки справа вверху.
   * @returns Локатор кнопки.
   */
  get gotItButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит строку "Display phone in emails" страницы Technician App Information.
   * @returns Локатор пары ключ–значение.
   */
  get displayPhonePair(): Locator {
    return this.page.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: data.texts.displayPhone }),
    });
  }

  /**
   * Находит чекбокс переключателя "Display phone in emails".
   * @returns Локатор чекбокса.
   */
  get displayPhoneCheckbox(): Locator {
    return this.displayPhonePair.locator('app-round-switch input[type="checkbox"]');
  }

  /**
   * Находит видимый ползунок переключателя "Display phone in emails".
   * @returns Локатор ползунка.
   */
  get displayPhoneSlider(): Locator {
    return this.displayPhonePair.locator('app-round-switch .slider');
  }

  /**
   * Находит значение "Name displayed" техника кейса: появляется после загрузки настроек.
   * @returns Локатор текста.
   */
  get displayedTechnicianName(): Locator {
    return this.page.getByText(data.form.name, { exact: true }).first();
  }

  /**
   * Находит кнопку "Invite employee" страницы Manage Employees.
   * @returns Локатор кнопки.
   */
  get inviteButton(): Locator {
    return this.page
      .locator('app-button-icon.button-invite')
      .filter({ hasText: data.texts.inviteEmployee });
  }

  /**
   * Находит модальное окно "INVITE EMPLOYEE".
   * @returns Локатор окна.
   */
  get inviteModal(): Locator {
    return this.page.locator('app-modal-responsive').filter({
      has: this.page.locator('app-modal-title', { hasText: data.texts.inviteEmployee }),
    });
  }

  /**
   * Находит поле "First name" окна приглашения.
   * @returns Локатор поля.
   */
  get firstNameInput(): Locator {
    return this.inviteModal.locator('input[name="firstName"]');
  }

  /**
   * Находит поле "Last name" окна приглашения.
   * @returns Локатор поля.
   */
  get lastNameInput(): Locator {
    return this.inviteModal.locator('input[name="lastName"]');
  }

  /**
   * Находит поле "Email" окна приглашения.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.inviteModal.locator('input[name="email"]');
  }

  /**
   * Находит кнопку "Send invitation" окна приглашения.
   * @returns Локатор кнопки.
   */
  get sendInvitationButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.sendInvitation });
  }

  /**
   * Находит строку эмплои в таблице Manage Employees по Email.
   * @param email Email эмплои.
   * @returns Локатор строки.
   */
  getEmployeeRow(email: string): Locator {
    return this.page
      .locator('app-table-body-row')
      .filter({ has: this.page.locator('.email', { hasText: email }) });
  }

  /**
   * Находит пункт "Delete invite" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get deleteInviteOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: data.texts.deleteInvite });
  }

  /**
   * Находит кнопку подтверждения удаления в модальном окне.
   * @returns Локатор кнопки.
   */
  get confirmDeleteButton(): Locator {
    return this.page.locator('app-modal-responsive app-button').filter({
      hasText: data.confirmDeleteButton,
    });
  }

  /**
   * Находит поле Email страницы завершения регистрации эмплои на странице приглашённого.
   * @param page Страница приглашённого.
   * @returns Локатор поля.
   */
  getRegistrationEmailInput(page: Page): Locator {
    return page.locator('input[formcontrolname="email"]');
  }

  /**
   * Находит первое поле пароля страницы завершения регистрации эмплои на странице приглашённого.
   * @param page Страница приглашённого.
   * @returns Локатор поля.
   */
  getRegistrationPasswordInput(page: Page): Locator {
    return page.locator('input[type="password"]').first();
  }

  /**
   * Preconditions: подтверждённый техник кейса с заполненной регистрационной формой,
   * включённый "Display phone in emails", открытая страница Manage Employees.
   */
  async prepareCase(): Promise<void> {
    await this.page.addLocatorHandler(this.gotItButton, (button) => button.click());
    this.inviteeEmail = data.buildInviteeEmail();
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.enableDisplayPhone();
    await this.openManageEmployees();
  }

  /**
   * Перебирает адреса техника кейса и оставляет авторизованным первый пригодный:
   * подтверждённый, неподтверждённый (подтверждает по письму) или свободный (регистрирует).
   * @returns Email техника, под которым выполнен вход.
   */
  async selectTechnicianEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildTechnicianEmail(attempt);
      const code = await this.submitLogin(email);
      if (code === data.loginCodes.ok) return email;
      if (code === data.loginCodes.unknownEmail) await this.registerEmail(email);
      else if (code !== data.loginCodes.unconfirmed) continue;
      await this.confirmEmail(email);
      await this.checkEqual(
        await this.submitLogin(email),
        data.loginCodes.ok,
        'Код входа логина техника',
      );
      return email;
    }
    throw new Error(`Нет пригодного адреса техника среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN; если аккаунта техника ещё нет — заполняет
   * и отправляет "Fill in to complete the registration".
   */
  async openTechnicianPortal(): Promise<void> {
    const roles = await this.readAccountRoles();
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    // После "Access now" стенд перезагружает "/" и только потом открывает Customers.
    await this.waitForRoute(data.routes.customers);
    if (!roles.includes(data.roles.technician)) await this.submitTechnicianForm();
  }

  /**
   * Заполняет "Name displayed", "Send replies to", "Contact phone" и нажимает "Submit";
   * дожидается успешного POST confirm-technician и аккаунта техника.
   */
  async submitTechnicianForm(): Promise<void> {
    await this.openRoute(data.routes.technicianCreate);
    await this.checkValue(this.emailInput, this.email);
    await this.fill(this.nameInput, data.form.name);
    await this.fill(this.supportEmailInput, this.email, { sensitive: true });
    await this.fill(this.phoneInput, data.form.phone);
    const submitResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.submitRequest),
    );
    await this.click(this.submitButton);
    await this.checkEqual(
      (await submitResponse).ok(),
      true,
      `Успешность ${data.submitRequest.method} ${data.submitRequest.path}`,
    );
    await this.checkAccountRole(data.roles.technician);
  }

  /** Открывает Technician App Information и включает "Display phone in emails", если он выключен. */
  async enableDisplayPhone(): Promise<void> {
    await this.openRoute(data.routes.appInformation);
    // Переключатель отрисовывается до загрузки настроек: состояние читается после имени техника.
    await this.waitFor(this.displayedTechnicianName);
    await this.waitFor(this.displayPhonePair);
    if (!(await this.displayPhoneCheckbox.isChecked())) {
      await this.click(this.displayPhoneSlider);
      await this.checkCheckbox(this.displayPhoneCheckbox);
      await this.openRoute(data.routes.appInformation);
      await this.waitFor(this.displayedTechnicianName);
    }
    await this.checkCheckbox(this.displayPhoneCheckbox);
  }

  /** Открывает "Manage Employees" и дожидается списка эмплои и кнопки "Invite employee". */
  async openManageEmployees(): Promise<void> {
    const listResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.openRoute(data.routes.manageEmployees);
    await listResponse;
    await this.waitForButtonDelay(this.inviteButton);
  }

  /**
   * Ждёт отрисовки кнопки и задержки app-button: клик раньше 300 мс после отрисовки теряется.
   * @param button Кнопка app-button.
   */
  async waitForButtonDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки [локатор=${button}, мс=${data.buttonClickDelayMs}]`, async () => {
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (until) => performance.now() >= until,
        shownAt + data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Удаляет приглашение эмплои кейса опцией "Delete invite" меню 3dot, если строка есть.
   * Открывает страницу Manage Employees заново.
   */
  async deleteInvite(): Promise<void> {
    await this.openManageEmployees();
    const row = this.getEmployeeRow(this.inviteeEmail);
    if ((await row.count()) === 0) return;
    await this.click(row.locator('app-context-menu'));
    await this.click(this.deleteInviteOption);
    await test.step(`Дождаться удаления или окна подтверждения [кнопка=${data.confirmDeleteButton}]`, async () => {
      await expect
        .poll(async () => (await this.confirmDeleteButton.isVisible()) || (await row.count()) === 0)
        .toBe(true);
    });
    if (await this.confirmDeleteButton.isVisible()) await this.click(this.confirmDeleteButton);
    await this.waitFor(row, 'detached');
  }

  /**
   * Ищет письма-приглашения, адресованные приглашаемому эмплои, за последние сутки.
   * @returns Найденные письма.
   */
  async findInviteMails(): Promise<MailMessage[]> {
    const mails = await this.mailbox.findMails({
      recipient: this.inviteeEmail,
      since: new Date(Date.now() - data.mail.lookbackMs),
    });
    return mails.filter((mail) => data.mail.inviteSubject.test(mail.subject));
  }

  /** Удаляет из ящика письма, адресованные приглашаемому эмплои (ошибки IMAP повторяются). */
  async deleteInviteMails(): Promise<void> {
    await test.step(`Очистить ящик от писем приглашаемого [тайм-аут_мс=${data.cleanupTimeoutMs}]`, async () => {
      await expect(async () => {
        await this.mailbox.deleteMails(
          await this.mailbox.findMails({
            recipient: this.inviteeEmail,
            since: new Date(Date.now() - data.mail.lookbackMs),
          }),
        );
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /** Шаг 1: нажимает "Invite employee" и дожидается полей окна. */
  async openInviteModal(): Promise<void> {
    await this.click(this.inviteButton);
    await this.waitFor(this.firstNameInput);
  }

  /** Шаг 2: вводит имя, фамилию и Email приглашаемого. */
  async fillInviteForm(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.inviteEmailInput, this.inviteeEmail, { sensitive: true });
  }

  /** Шаг 3: нажимает "Send invitation" и дожидается закрытия окна. */
  async submitInvitation(): Promise<void> {
    await this.waitForButtonDelay(this.sendInvitationButton);
    this.invitationSentAt = new Date();
    await this.click(this.sendInvitationButton);
    await this.waitFor(this.inviteModal, 'hidden');
  }

  /**
   * Шаг 4: ждёт по IMAP письма-приглашения, адресованные приглашаемому, и прикладывает текст последнего к отчёту.
   * @returns Найденные письма-приглашения (пустой список, если письмо не пришло за время ожидания).
   */
  async waitForInviteMails(): Promise<MailMessage[]> {
    return test.step(`Дождаться письма-приглашения по IMAP [ожидание_мс=${data.mail.waitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              mails = await this.findInviteMails();
            } catch (error) {
              lastError = String(error);
            }
            return mails.length;
          },
          {
            message: `Письмо-приглашение приглашаемому после ${this.invitationSentAt.toISOString()} (последняя ошибка IMAP: ${lastError || 'нет'})`,
            timeout: data.mail.waitMs,
            intervals: [data.mail.pollIntervalMs],
          },
        )
        .toBeGreaterThan(0)
        .catch(() => undefined);
      const mail = this.selectLatestMail(mails);
      if (mail)
        await test.info().attach('invite-mail.txt', {
          body: `Reply-To: ${mail.replyTo}\n${this.readMailText(mail)}\n\n${mail.html}`,
          contentType: 'text/plain',
        });
      return mails;
    });
  }

  /**
   * Выбирает самое новое письмо.
   * @param mails Письма.
   * @returns Последнее письмо или undefined.
   */
  selectLatestMail(mails: MailMessage[]): MailMessage | undefined {
    return [...mails].sort((a, b) => b.uid - a.uid)[0];
  }

  /**
   * Собирает видимый текст письма: тема, HTML без разметки и текстовая часть.
   * @param mail Письмо.
   * @returns Текст письма.
   */
  readMailText(mail: MailMessage): string {
    return `${mail.subject}\n${this.convertHtmlToText(mail.html)}\n${mail.text}`;
  }

  /**
   * Убирает из HTML письма стили, скрипты и разметку и раскрывает HTML-сущности.
   * @param html HTML письма.
   * @returns Видимый текст письма.
   */
  convertHtmlToText(html: string): string {
    return html
      .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)))
      .replace(/&amp;/gi, '&')
      .replace(/[ \t]+/g, ' ');
  }

  /**
   * Достаёт адрес из заголовка Reply-To ("Name <a@b>" или "a@b").
   * @param header Значение заголовка.
   * @returns Адрес в нижнем регистре.
   */
  parseAddress(header: string): string {
    const match = /<([^>]+)>/.exec(header);
    return (match?.[1] ?? header).trim().toLowerCase();
  }

  /**
   * Достаёт из HTML письма-приглашения адрес ссылки "Complete registration".
   * @param mail Письмо-приглашение.
   * @returns Абсолютный адрес ссылки или пустая строка, если ссылки нет.
   */
  readInviteUrl(mail: MailMessage): string {
    for (const match of mail.html.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = (match[2] ?? '').replace(/&amp;/g, '&');
      const text = this.convertHtmlToText(match[3] ?? '');
      if (data.mail.registrationLink.test(text) && URL.canParse(href, this.page.url()))
        return new URL(href, this.page.url()).href;
    }
    return '';
  }

  /**
   * Шаг 5: открывает ссылку из письма в отдельной сессии приглашённого и дожидается поля пароля.
   * @param url Адрес ссылки "Complete registration".
   * @returns Страница приглашённого.
   */
  async openInviteLink(url: string): Promise<Page> {
    this.inviteeContext = await this.browser.newContext();
    const inviteePage = await this.inviteeContext.newPage();
    await test.step(`Открыть ссылку письма в сессии приглашённого [тайм-аут_мс=${data.pageLoadTimeoutMs}]`, async () => {
      await inviteePage.goto(url, { timeout: data.pageLoadTimeoutMs });
      await this.getRegistrationPasswordInput(inviteePage).waitFor({
        timeout: data.pageLoadTimeoutMs,
      });
    });
    return inviteePage;
  }

  /** Cleanup: удаляет приглашение ("Delete invite"), письма приглашаемому и письма подтверждения логина. */
  async cleanUp(): Promise<void> {
    await this.inviteeContext?.close();
    if (!this.email) return this.cleanCase();
    await cleanUpAll([
      () => this.deleteInvite(),
      () => this.deleteInviteMails(),
      () => this.cleanCase(),
    ]);
  }

  /**
   * Сценарий AA-900103-001: техник с включённым "Display phone in emails" приглашает эмплои;
   * письмо содержит Reply-To техника, имя техника, ссылку регистрации и контакты (email и телефон);
   * ссылка открывает регистрацию эмплои.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInviteMailContents({
    employeeInviteMailContentsPage: employees,
    expectedResult,
  }: EmployeeInviteMailContentsFixtures): Promise<void> {
    // Шаг 1: окно "INVITE EMPLOYEE".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModal, data.expected.modal);
    // Шаг 2: имя, фамилия и Email приглашаемого.
    await employees.fillInviteForm();
    await employees.checkValue(
      employees.firstNameInput,
      data.invitee.firstName,
      data.expected.fields,
    );
    await employees.checkValue(
      employees.lastNameInput,
      data.invitee.lastName,
      data.expected.fields,
    );
    await employees.checkValue(
      employees.inviteEmailInput,
      employees.inviteeEmail,
      data.expected.fields,
    );
    // Шаг 3: отправка приглашения и письмо приглашённому.
    await employees.submitInvitation();
    const mails = await employees.waitForInviteMails();
    await employees.checkMinimum(
      mails.length,
      1,
      '3.1 Число писем-приглашений приглашённому',
      data.expected.mailReceived,
    );
    // Шаг 4: содержимое письма.
    const mail = employees.selectLatestMail(mails) as MailMessage;
    const mailText = employees.readMailText(mail);
    await employees.checkEqual(
      employees.parseAddress(mail.replyTo),
      employees.email.toLowerCase(),
      '4.1 Адрес Reply-To письма-приглашения',
      data.expected.replyTo,
    );
    await employees.checkPattern(
      mailText,
      new RegExp(
        `${formatRegExpLiteral(data.mail.invitePhrase)}\\s+${formatRegExpLiteral(data.form.name)}`,
        'i',
      ),
      '4.2 Имя техника в тексте приглашения',
      data.expected.technicianName,
    );
    const inviteUrl = employees.readInviteUrl(mail);
    await employees.checkPattern(
      inviteUrl,
      /^https?:\/\/\S+$/,
      '4.3 Ссылка "Complete registration" в письме',
      data.expected.registrationLink,
    );
    await employees.checkPattern(
      mailText,
      new RegExp(
        `${formatRegExpLiteral(data.mail.contactPhrase)}\\s+${formatRegExpLiteral(employees.email)}\\s*,?\\s*or\\s+call\\s+${data.mail.phonePattern}`,
        'i',
      ),
      '4.4 Контакты техника: support email и телефон',
      data.expected.contacts,
    );
    // Шаг 5: переход по ссылке подтверждения регистрации.
    const inviteePage = await employees.openInviteLink(inviteUrl);
    await employees.checkVisibility(
      employees.getRegistrationPasswordInput(inviteePage),
      data.expected.registrationPage,
    );
    await employees.checkValue(
      employees.getRegistrationEmailInput(inviteePage),
      employees.inviteeEmail,
      expectedResult,
    );
  }
}
