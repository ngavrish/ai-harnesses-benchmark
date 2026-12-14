import { test, type Locator, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w2.js';
import { EMPLOYEE_RELOGIN as data } from '../testdata/employeeRelogin.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.js';
import { TechnicianReloginPage } from './TechnicianReloginPage.js';

type EmployeeReloginFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeReloginFixtures.js').test>[2]
>[0];

/** "Manage Employees" техника кейса: приглашение эмплои кейса и письмо-приглашение. */
class CaseEmployeeInvite extends EmployeeInvitePage {
  /**
   * Связывает страницу "Manage Employees" с браузерной страницей техника и адресом эмплои кейса.
   * @param page Браузерная страница техника.
   * @param employeeEmail Адрес эмплои кейса.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Страница входа и портал техника кейса AA-900016-001 глазами эмплои техника.
 * Preconditions готовят подтверждённого техника "AA-900016 tech", приглашают эмплои кейса,
 * принимают приглашение по письму с паролем TEST_PASSWORD, выбирают эмплои портал техника и выходят
 * с сохранением cookie SignHistory; сценарий входит эмплои повторно и проверяет "Customers" и меню 9dot;
 * Cleanup закрывает 9dot, выходит из аккаунта и удаляет письма кейса.
 */
export class EmployeeReloginPage extends TechnicianReloginPage {
  /** Email эмплои кейса, под которым выполняется сценарий. */
  employeeEmail = '';

  /** Приглашения эмплои кейса, письма которых удаляются в Cleanup. */
  private readonly invites: CaseEmployeeInvite[] = [];

  /**
   * Построитель адресов техника кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return (attempt) => data.buildTechnicianEmail(attempt, this.repeat);
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит поле пароля страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get invitePasswordInput(): Locator {
    return this.page.locator('input[type="password"]').first();
  }

  /**
   * Preconditions: эмплои кейса принял приглашение техника, выбрал портал техника в текущем браузере
   * и вышел из аккаунта через меню пользователя; открыта страница "LOG IN TO EZ LYNK".
   */
  override async prepareCase(): Promise<void> {
    this.employeeEmail = await this.selectEmployeeEmail();
    this.email = this.employeeEmail;
    await this.openTechnicianPortal();
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    // Выход без clearCookies: cookie SignHistory хранит выбранный портал для повторного входа.
    await this.logOutThroughUserMenu();
    await this.loginEmailInput.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Перебирает адреса эмплои кейса и оставляет авторизованным первый пригодный: эмплои техника
   * (принявшего приглашение ранее) или свободный адрес (приглашает и принимает приглашение).
   * @returns Email эмплои кейса.
   */
  async selectEmployeeEmail(): Promise<string> {
    for (let attempt = 1; attempt <= data.maxEmployeeAttempts; attempt++) {
      const email = data.buildEmployeeEmail(attempt, this.repeat);
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerEmployee(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.ok && (await this.hasEmployeeAccount())) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес эмплои №${attempt} пропущен: код входа ${code}`,
      });
    }
    throw new Error(`Нет пригодного адреса эмплои среди ${data.maxEmployeeAttempts} вариантов`);
  }

  /**
   * Проверяет наличие у пользователя аккаунта эмплои техника.
   * @returns true, если такой аккаунт есть.
   */
  async hasEmployeeAccount(): Promise<boolean> {
    const roles = await this.readAccountRoles();
    test.info().annotations.push({ type: 'prep-roles', description: roles.join(', ') });
    return roles.some((role) => data.employeeRole.test(role));
  }

  /**
   * Техник кейса приглашает эмплои через "INVITE EMPLOYEE", эмплои принимает приглашение по письму.
   * @param employeeEmail Адрес эмплои кейса.
   */
  async registerEmployee(employeeEmail: string): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    const invite = new CaseEmployeeInvite(this.page, employeeEmail);
    this.invites.push(invite);
    await invite.openManageEmployees();
    if (await invite.employeeRow.isVisible()) {
      await invite.deleteInvite();
      await invite.openManageEmployees();
    }
    await invite.openInviteModal();
    await invite.fillInvitee();
    // Старое письмо-приглашение ведёт на удалённое приглашение: ящик очищается до отправки нового.
    await invite.deleteInviteMails();
    await invite.sendInvitation();
    const message = await invite.waitForInviteMail();
    if (!message) throw new Error(`Письмо-приглашение не пришло: ${invite.mailPollSummary}`);
    await this.confirmInvite(this.readInviteUrl(message), employeeEmail);
  }

  /**
   * Достаёт из HTML письма-приглашения адрес ссылки "Complete registration".
   * @param message Письмо-приглашение.
   * @returns Адрес ссылки.
   */
  readInviteUrl(message: MailMessage): string {
    const texts: string[] = [];
    for (const match of message.html.matchAll(
      /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const href = (match[2] ?? '').replace(/&amp;/g, '&');
      const text = (match[3] ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .trim();
      texts.push(text);
      if (data.inviteMail.button.test(text) && URL.canParse(href, this.page.url()))
        return new URL(href, this.page.url()).href;
    }
    throw new Error(
      `В письме-приглашении нет ссылки "Complete registration" (${texts.join(' | ')})`,
    );
  }

  /**
   * Открывает ссылку письма-приглашения без сессии техника, на странице "Fill in to complete
   * the registration" задаёт пароль TEST_PASSWORD и нажимает "Proceed".
   * @param url Адрес ссылки "Complete registration".
   * @param employeeEmail Адрес эмплои кейса.
   */
  async confirmInvite(url: string, employeeEmail: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(url);
    await this.waitFor(this.invitePasswordInput);
    await this.checkValue(this.inviteEmailInput, employeeEmail);
    await this.fill(this.getField('password'), data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.getField('confirmPassword'), data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    // Стенд после "Proceed" может показать Terms of Use и Privacy Policy, затем
    // "WELCOME TO EZ LYNK! You've successfully completed the registration."
    await this.confirmInviteLegalDocument(this.termsHeading);
    await this.confirmInviteLegalDocument(this.privacyHeading);
    await this.waitFor(this.inviteCompletedMessage);
  }

  /**
   * Дожидается юридического документа или сообщения об успешной регистрации и принимает документ,
   * если показан он.
   * @param heading Заголовок ожидаемого документа ("Please read and accept ...").
   */
  async confirmInviteLegalDocument(heading: Locator): Promise<void> {
    await this.waitFor(heading.or(this.inviteCompletedMessage).first());
    if (await this.inviteCompletedMessage.isVisible()) return;
    await this.confirmLegalDocument();
    await this.waitFor(heading, 'hidden');
  }

  /**
   * Находит поле Email страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.page.locator('input[formcontrolname="email"]');
  }

  /**
   * Находит сообщение об успешной регистрации эмплои ("You've successfully completed the registration").
   * @returns Локатор сообщения.
   */
  get inviteCompletedMessage(): Locator {
    return this.page.getByText(data.inviteMail.completed).first();
  }

  /** Cleanup: закрывает меню 9dot, выходит из аккаунта и удаляет письма подтверждения и приглашения. */
  override async cleanUpCase(): Promise<void> {
    await super.cleanUpCase();
    for (const invite of this.invites) await invite.deleteInviteMails();
  }

  /**
   * Сценарий AA-900016-001: повторный вход эмплои техника, ранее выбравшего портал техника, открывает
   * "Customers" портала техника; меню 9dot предлагает "Fleet Manager" и не содержит пунктов
   * администратора или сотрудника поддержки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeeRelogin({
    employeeReloginPage: relogin,
    expectedResult,
  }: EmployeeReloginFixtures): Promise<void> {
    await relogin.checkTextContains(
      relogin.loginHeader,
      data.texts.loginHeader,
      data.expected.loginForm,
    );
    await relogin.checkVisibility(
      [relogin.loginEmailInput, relogin.loginPasswordInput, relogin.logInSubmitButton],
      data.expected.loginForm,
    );
    // Шаги 1–2: ввести Email и пароль эмплои на странице "LOG IN TO EZ LYNK".
    await relogin.fill(relogin.loginEmailInput, relogin.employeeEmail, { sensitive: true });
    await relogin.fill(relogin.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    // Шаг 3: нажать "Log in".
    await relogin.submitRelogin();
    await relogin.checkUrl(relogin.page, data.customersUrl, {}, data.expected.customers);
    await relogin.checkVisibility(relogin.customersList, data.expected.customers);
    await relogin.checkText(relogin.portalTitle, data.employeePortalTitle, data.expected.customers);
    await relogin.checkClass(relogin.customersLink, data.activeLinkClass, data.expected.customers);
    await relogin.checkVisibility(relogin.switchPortalToggle, data.expected.nineDot);
    // Шаг 4: нажать 9dot.
    await relogin.openSwitchPortalMenu();
    await relogin.checkVisibility(relogin.fleetManagerPortal, data.expected.mainCompany);
    await relogin.checkEqual(
      await relogin.readHasFleetManagerAccount(),
      false,
      'Наличие аккаунта Fleet Manager у эмплои',
      data.expected.mainCompany,
    );
    await relogin.checkPatternAbsent(
      await relogin.readSwitchPortalMenuText(),
      data.forbiddenPortals,
      'Текст меню 9dot',
      expectedResult,
    );
  }
}
