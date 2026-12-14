import { test, type Locator, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w7.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { EMPLOYEE_INVITE_DISPLAY_PHONE as data } from '../testdata/employeeInviteDisplayPhone.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.w7-1.js';

type EmployeeInviteDisplayPhoneFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInviteDisplayPhoneFixtures.w7.js').test>[2]
>[0];

/**
 * Страницы "Technician App Information" и "Manage Employees" техника кейса AA-900787-001 и
 * письмо-приглашение эмплои. Preconditions: подтверждённый логин техника (регистрация и письмо
 * "Confirm your EZ LYNK login" по IMAP), "Access now" в блоке TECHNICIAN, форма
 * "Fill in to complete the registration" с "Contact phone" +12025550187, выключенный
 * "Display phone in emails". Наследует вход, регистрацию и подтверждение логина
 * от GuestTechnicianRegistrationPage. Работает только через UI: состояние переключателя, строка
 * приглашения и роли аккаунта читаются с экрана или из ответов, которые отправило само приложение.
 */
export class EmployeeInviteDisplayPhonePage extends GuestTechnicianRegistrationPage {
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /** Email приглашаемого эмплои (метка прогона и повтора). */
  inviteeEmail = '';

  private invitationSentAt = new Date();

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она перекрывает кнопки справа вверху.
   * @returns Локатор кнопки.
   */
  get gotItButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит строку "Display phone in emails" блока OVERVIEW страницы Technician App Information.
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
   * Находит кнопку "Delete" модального окна "DELETE THIS EMPLOYEE?".
   * @returns Локатор кнопки.
   */
  get confirmDeleteButton(): Locator {
    return this.page.locator('app-modal-responsive app-button').filter({
      hasText: data.confirmDeleteButton,
    });
  }

  /**
   * Preconditions: подтверждённый техник кейса с "Contact phone" +12025550187,
   * выключенный "Display phone in emails", открытая страница Technician App Information.
   */
  async prepareCase(): Promise<void> {
    await this.page.addLocatorHandler(this.gotItButton, (button) => button.click());
    this.inviteeEmail = data.buildInviteeEmail();
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.setDisplayPhone(false);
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

  /** Открывает Technician App Information и дожидается загрузки настроек техника. */
  async openAppInformation(): Promise<void> {
    await this.openRoute(data.routes.appInformation);
    // Переключатель отрисовывается до загрузки настроек: состояние читается после имени техника.
    await this.waitFor(this.displayedTechnicianName);
    await this.waitFor(this.displayPhonePair);
  }

  /**
   * Приводит "Display phone in emails" в нужное состояние (подготовка и Cleanup):
   * кликает ползунок, если состояние другое, и проверяет его после перезагрузки страницы.
   * @param enabled Нужное состояние переключателя.
   */
  async setDisplayPhone(enabled: boolean): Promise<void> {
    await this.openAppInformation();
    if ((await this.displayPhoneCheckbox.isChecked()) !== enabled) {
      await this.click(this.displayPhoneSlider);
      await this.checkCheckbox(this.displayPhoneCheckbox, { not: !enabled });
      await this.openAppInformation();
    }
    await this.checkCheckbox(this.displayPhoneCheckbox, { not: !enabled });
  }

  /** Шаг 1: включает "Display phone in emails" кликом по ползунку в блоке OVERVIEW. */
  async enableDisplayPhone(): Promise<void> {
    await this.click(this.displayPhoneSlider);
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

  /** Шаг 2: открывает "Invite employee", вводит имя, фамилию и Email и нажимает "Send invitation". */
  async sendInvitation(): Promise<void> {
    await this.openManageEmployees();
    await this.click(this.inviteButton);
    await this.waitFor(this.firstNameInput);
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.inviteEmailInput, this.inviteeEmail, { sensitive: true });
    await this.waitForButtonDelay(this.sendInvitationButton);
    this.invitationSentAt = new Date();
    await this.click(this.sendInvitationButton);
    await this.waitFor(this.inviteModal, 'hidden');
  }

  /**
   * Удаляет приглашение эмплои кейса опцией "Delete invite" меню 3dot и кнопкой "Delete"
   * окна "DELETE THIS EMPLOYEE?", если строка есть.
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

  /**
   * Шаг 3: ждёт по IMAP письмо-приглашение приглашаемому и прикладывает его текст к отчёту.
   * @returns Текст самого нового письма-приглашения (пустая строка, если письмо не пришло).
   */
  async readInviteMailText(): Promise<string> {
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
      const mail = [...mails].sort((a, b) => b.uid - a.uid)[0];
      if (!mail) return '';
      const text = `${mail.subject}\n${this.convertHtmlToText(mail.html)}\n${mail.text}`;
      await test.info().attach('invite-mail.txt', { body: text, contentType: 'text/plain' });
      return text;
    });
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
   * Cleanup: выключает "Display phone in emails", удаляет приглашение ("Delete invite"),
   * письма приглашаемому и письма подтверждения логина.
   */
  async cleanUp(): Promise<void> {
    if (!this.email) return this.cleanCase();
    await cleanUpAll([
      () => this.setDisplayPhone(false),
      () => this.deleteInvite(),
      () => this.deleteInviteMails(),
      () => this.cleanCase(),
    ]);
  }

  /**
   * Сценарий AA-900787-001: техник включает "Display phone in emails", приглашает эмплои,
   * и в письме-приглашении виден номер "Contact phone".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDisplayPhoneInMail({
    employeeInviteDisplayPhonePage: technician,
    expectedResult,
  }: EmployeeInviteDisplayPhoneFixtures): Promise<void> {
    // Шаг 1: включить "Display phone in emails" в блоке OVERVIEW.
    await technician.enableDisplayPhone();
    await technician.checkCheckbox(technician.displayPhoneCheckbox, {}, data.expected.switchOn);
    // Шаг 2: пригласить эмплои на странице Manage Employees.
    await technician.sendInvitation();
    // Шаг 3: номер "Contact phone" в письме-приглашении.
    const mailText = await technician.readInviteMailText();
    await technician.checkPattern(
      mailText,
      data.mail.phonePattern,
      '3.1 Номер "Contact phone" в письме-приглашении',
      expectedResult,
    );
  }
}
