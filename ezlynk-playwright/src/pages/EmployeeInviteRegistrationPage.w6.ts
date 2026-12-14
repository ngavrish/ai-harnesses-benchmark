import { test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w6.js';
import { EMPLOYEE_INVITE_REGISTRATION as data } from '../testdata/employeeInviteRegistration.w6.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.w5.js';
import { EmployeeActivationPage } from './EmployeeActivationPage.w6-1.js';
import { PortalSwitchPage } from './PortalSwitchPage.w6-1.js';

type EmployeeInviteRegistrationFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInviteRegistrationFixtures.w6.js').test>[2]
>[0];

/**
 * "Manage Employees" техника A во второй браузерной сессии для одного приглашаемого кейса:
 * поиск строки по Email, приглашение, письмо-приглашение и удаление строки в Cleanup.
 */
class CaseOwnerInvite extends EmployeeActivationPage {
  /**
   * Связывает страницу "Manage Employees" с сессией техника A и приглашаемым кейса.
   * @param page Браузерная страница техника A.
   * @param browser Браузер теста.
   * @param employeeEmail Адрес приглашаемого.
   * @param invitee "First name" и "Last name" приглашаемого.
   */
  constructor(
    page: Page,
    browser: Browser,
    employeeEmail: string,
    protected override readonly invitee: { firstName: string; lastName: string },
  ) {
    super(page, browser, employeeEmail);
  }

  /**
   * Находит пункт "Delete employee" (или "Delete invite") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /** Вводит "First name", "Last name" и "Email" приглашаемого в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, this.invitee.firstName);
    await this.fill(this.lastNameInput, this.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Ищет письма-приглашения приглашаемому (с кнопкой "Complete registration"): письмо "Confirm login"
   * регистрации того же адреса приглашением не считается.
   * @returns Найденные письма-приглашения.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter((message) =>
      data.texts.inviteButton.test(message.html),
    );
  }

  /** Находит строку приглашаемого (с неактивными) и читает её статус. */
  async findEmployeeRow(): Promise<void> {
    await this.openEmployeeRow();
    await this.setShowNotActive(true);
  }

  /**
   * Preconditions: отправляет приглашение кнопкой "Invite employee"; строка прошлой попытки того же адреса
   * и старые письма-приглашения удаляются до отправки.
   */
  async sendCaseInvite(): Promise<void> {
    await this.findEmployeeRow();
    if (this.employeeStatus !== undefined) {
      await this.deleteInvite();
      await this.findEmployeeRow();
    }
    await this.openInviteModal();
    await this.fillInvitee();
    await this.deleteInviteMails();
    await this.sendInvitation();
  }

  /** Cleanup: удаляет строку приглашаемого ("Delete employee"/"Delete invite" → "Delete"), если она есть. */
  async deleteCaseRow(): Promise<void> {
    await this.findEmployeeRow();
    if (this.employeeStatus !== undefined) await this.deleteInvite();
  }
}

/**
 * Регистрация нового эмплои по письму и приглашение существующего пользователя (AA-900816-001).
 * Preconditions регистрируют существующего пользователя "AA-900816 tech" с аккаунтом техника; техник A во второй
 * браузерной сессии приглашает его и нового эмплои; ссылка из письма нового эмплои запоминается, сессия
 * страницы теста сбрасывается. Сценарий регистрирует нового эмплои по ссылке, входит существующим
 * пользователем и открывает приглашение через "Roles Shared with Me". Cleanup выходит из аккаунта,
 * техник A удаляет обе строки, письма кейса удаляются.
 */
export class EmployeeInviteRegistrationPage extends PortalSwitchPage {
  /** Браузер теста: в нём открывается сессия техника A. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса нового эмплои. */
  attempt = 0;

  /** Email существующего пользователя кейса. */
  technicianEmail = '';

  /** Ссылка "Complete registration" из письма-приглашения нового эмплои. */
  inviteUrl = '';

  /** Контекст второй браузерной сессии техника A. */
  private ownerContext: BrowserContext | undefined;

  /** Приглашения кейса в "Manage Employees" техника A: новый эмплои и существующий пользователь. */
  private ownerInvites: CaseOwnerInvite[] = [];

  /**
   * Находит видимый пункт "Roles Shared with Me" с приглашением техника A ("Accept invitation").
   * @returns Локатор пункта.
   */
  get pendingEmployeeItem(): Locator {
    return this.page
      .locator('li.account-item:visible')
      .filter({ has: this.page.locator('.accept-invite') })
      .filter({ hasText: data.texts.employeeAtOwner });
  }

  /**
   * Находит кнопку "Accept invitation" пункта приглашения техника A.
   * @returns Локатор кнопки.
   */
  get acceptInvitationButton(): Locator {
    return this.pendingEmployeeItem
      .locator('.accept-invite')
      .filter({ hasText: data.texts.acceptInvitation });
  }

  /**
   * Находит страницу заполнения данных аккаунта эмплои "Fill in to complete the registration".
   * @returns Локатор страницы.
   */
  get employeeConfirmation(): Locator {
    return this.page.locator('app-employee-confirmation');
  }

  /**
   * Находит заголовок страницы заполнения данных аккаунта эмплои.
   * @returns Локатор заголовка.
   */
  get employeeConfirmationHeader(): Locator {
    return this.employeeConfirmation.locator('.public-content__header-text');
  }

  /**
   * Находит поле "Email" страницы заполнения данных аккаунта эмплои.
   * @returns Локатор поля.
   */
  get employeeConfirmationEmailInput(): Locator {
    return this.employeeConfirmation.locator('input[name="email"]');
  }

  /**
   * Подтверждает логин по ссылке "Confirm login". Под нагрузкой стенд отвечает на запрос подтверждения дольше
   * лимита метода: такой таймаут не прерывает подготовку, результат подтверждения проверяет следующий вход
   * (неподтверждённый адрес пропускается, и подготовка берёт запасной).
   * @param email Зарегистрированный неподтверждённый Email.
   */
  override async confirmEmail(email: string): Promise<void> {
    try {
      await super.confirmEmail(email);
    } catch (error) {
      if (!(error instanceof MethodTimeoutError)) throw error;
      test.info().annotations.push({
        type: 'prep',
        description: 'Ответ на запрос подтверждения логина не дождались; результат проверит вход',
      });
    }
  }

  /**
   * Preconditions: существующий пользователь кейса с аккаунтом техника; техник A пригласил его и нового эмплои;
   * ссылка из письма нового эмплои получена; приглашённые не авторизованы.
   */
  override async prepareCase(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для сессии техника A');
    this.party = data.technician;
    this.technicianEmail = await this.selectTechnicianEmail();
    this.employeeEmail = data.buildNewEmployeeEmail(this.attempt);
    this.ownerContext = await this.browser.newContext();
    const ownerPage = await this.ownerContext.newPage();
    const newEmployee = new CaseOwnerInvite(
      ownerPage,
      this.browser,
      this.employeeEmail,
      data.invitees.newEmployee,
    );
    const existingUser = new CaseOwnerInvite(
      ownerPage,
      this.browser,
      this.technicianEmail,
      data.invitees.existingUser,
    );
    this.ownerInvites = [newEmployee, existingUser];
    await newEmployee.logIn();
    await newEmployee.sendCaseInvite();
    await existingUser.sendCaseInvite();
    const message = await newEmployee.waitForInviteMail();
    if (!message)
      throw new Error(
        `Подготовка: письмо-приглашение нового эмплои не пришло: ${newEmployee.mailPollSummary}`,
      );
    this.inviteUrl = this.readInviteUrl(message);
    await this.page.context().clearCookies();
  }

  /** Шаг 1: открывает ссылку "Complete registration" из письма-приглашения нового эмплои. */
  async openInviteLink(): Promise<void> {
    await this.openRoute(this.inviteUrl);
    await this.invitePasswordInput.waitFor({ timeout: data.portalLoadTimeoutMs });
    await this.checkValue(this.inviteEmailInput, this.employeeEmail);
  }

  /**
   * Шаг 2: вводит пароль и подтверждение пароля, нажимает "Proceed", принимает юридические документы,
   * если стенд их показывает, и дожидается сообщения об успешной регистрации.
   */
  async submitEmployeeRegistration(): Promise<void> {
    await this.fill(this.getField('password'), data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.fill(this.getField('confirmPassword'), data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    await this.waitForClickDelay();
    await this.click(this.proceedButton);
    for (const next of [this.renderedLegalDocumentFrame, this.privacyTitle]) {
      await this.inviteCompletedMessage
        .or(next)
        .first()
        .waitFor({ timeout: data.portalLoadTimeoutMs });
      if (await this.inviteCompletedMessage.isVisible()) return;
      await this.confirmLegalDocument();
    }
    await this.inviteCompletedMessage.waitFor({ timeout: data.portalLoadTimeoutMs });
  }

  /**
   * Читает статус строки нового эмплои в "Manage Employees" техника A.
   * @returns Статус строки либо undefined, если строки нет.
   */
  async readNewEmployeeStatus(): Promise<string | undefined> {
    const [newEmployee] = this.ownerInvites;
    if (!newEmployee) throw new Error('Нет сессии техника A');
    await newEmployee.findEmployeeRow();
    return newEmployee.employeeStatus;
  }

  /**
   * Шаг 3: выходит из аккаунта (если открыт портал), входит существующим пользователем и на экране выбора
   * портала нажимает "Access now" в блоке TECHNICIAN.
   */
  async logInAsExistingUser(): Promise<void> {
    if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
    this.email = this.technicianEmail;
    const code = await this.submitLogin(this.technicianEmail);
    if (code !== data.loginCodes.ok) throw new Error(`Вход существующего пользователя: ${code}`);
    await this.openTechnicianPortal();
    await this.closeSwitchAppsHint();
  }

  /** Шаг 4: открывает боковое меню, "Roles Shared with Me" и приглашение техника A ("Accept invitation"). */
  async openInvitationFromRoles(): Promise<void> {
    await this.openSidebar();
    await this.click(this.rolesSharedWithMeToggle);
    await this.click(this.acceptInvitationButton);
    await this.employeeConfirmationHeader.waitFor({ timeout: data.portalLoadTimeoutMs });
  }

  /**
   * Cleanup: выходит из аккаунта; техник A удаляет строки обоих приглашаемых и письма-приглашения;
   * письма подтверждения логина удаляются; сессия техника A закрывается.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      await this.cleanUpSession();
    } finally {
      try {
        for (const invite of this.ownerInvites) {
          await invite.deleteCaseRow();
          await invite.deleteInviteMails();
        }
      } finally {
        await this.ownerContext?.close();
      }
    }
  }

  /**
   * Сценарий AA-900816-001: новый эмплои завершает регистрацию по ссылке из письма; существующий пользователь
   * открывает приглашение через "Roles Shared with Me" и попадает на страницу заполнения данных аккаунта эмплои.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInviteRegistration({
    employeeInviteRegistrationPage: invite,
    expectedResult,
  }: EmployeeInviteRegistrationFixtures): Promise<void> {
    // Шаг 1: перейти по ссылке из письма-приглашения нового эмплои.
    await invite.openInviteLink();
    // Шаг 2: заполнить данные аккаунта нового эмплои.
    await invite.submitEmployeeRegistration();
    await invite.checkVisibility(invite.inviteCompletedMessage, data.expected.registered);
    await invite.checkEqual(
      await invite.readNewEmployeeStatus(),
      data.statuses.active,
      'Статус нового эмплои в "Manage Employees" техника A',
      data.expected.registered,
    );
    // Шаг 3: выйти, войти существующим пользователем, TECHNICIAN "Access now".
    await invite.logInAsExistingUser();
    // Шаг 4: открыть приглашение через "Roles Shared with Me".
    await invite.openInvitationFromRoles();
    await invite.checkText(
      invite.employeeConfirmationHeader,
      data.texts.registrationHeader,
      data.expected.employeeForm,
    );
    await invite.checkValue(
      invite.employeeConfirmationEmailInput,
      invite.technicianEmail,
      expectedResult,
    );
  }
}
