import { test, type Locator, type Page } from '@playwright/test';
import { EMPLOYEE_INVITATION_ACCEPT as data } from '../testdata/employeeInvitationAccept.js';
import { expect } from '../ui/failureEvidence.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeInvitationAcceptFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeInvitationAcceptFixtures.js').test>[2]
>[0];

/** Аккаунт пользователя из ответа GET /api/web-application/operation/info. */
type UserAccount = {
  masterSignature?: string;
  isConfirmed?: boolean;
  roleRealm?: { alias?: string };
};

/**
 * "Manage Employees" пригласившей компании кейса: приглашение техника кейса эмплои,
 * удаление эмплои (или ожидающего приглашения) и писем-приглашений.
 */
class CaseInvitation extends EmployeeInvitePage {
  /**
   * Связывает страницу "Manage Employees" с браузерной страницей компании и адресом техника кейса.
   * @param page Браузерная страница компании.
   * @param employeeEmail Адрес техника кейса.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит пункт "Delete employee" (или "Delete invite" для непринятого приглашения) открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
  }

  /** Вводит "First name" AA900037, "Last name" Employee и Email техника кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Боковое меню "Roles Shared with Me" и страница "Fill in to complete the registration" кейса AA-900037-001.
 * Preconditions через web и IMAP регистрируют техника "AA-900037 tech" и пригласившую компанию
 * "AA-900037 company" (оба с меткой прогона), компания приглашает техника эмплои, техник входит
 * и открывает "Customers". Сценарий принимает приглашение через "Accept invitation";
 * Cleanup в сессии компании удаляет эмплои ("Delete employee" → "Delete") и письма кейса.
 */
export class EmployeeInvitationAcceptPage extends PortalSwitchPage {
  /** Email пригласившей компании (для Cleanup). */
  companyEmail = '';

  /** Приглашения техника кейса, письма которых удаляются в Cleanup. */
  private readonly invitations: CaseInvitation[] = [];

  /**
   * Находит видимый пункт "Roles Shared with Me" с ожидающим приглашением ("Accept invitation").
   * @returns Локатор пункта.
   */
  get pendingEmployeeItem(): Locator {
    return this.page
      .locator('li.account-item:visible')
      .filter({ has: this.page.locator('.accept-invite') });
  }

  /**
   * Находит текст пункта с ожидающим приглашением ("Employee at <компания>" и "Accept invitation").
   * @returns Локатор текста пункта.
   */
  get pendingEmployeeText(): Locator {
    return this.pendingEmployeeItem.locator('.account-item-employee');
  }

  /**
   * Находит кнопку "Accept invitation" пункта с ожидающим приглашением.
   * @returns Локатор кнопки.
   */
  get acceptInvitationButton(): Locator {
    return this.pendingEmployeeItem
      .locator('.accept-invite')
      .filter({ hasText: data.texts.acceptInvitation });
  }

  /**
   * Находит страницу регистрации эмплои "Fill in to complete the registration".
   * @returns Локатор страницы.
   */
  get employeeConfirmation(): Locator {
    return this.page.locator('app-employee-confirmation');
  }

  /**
   * Находит заголовок страницы регистрации эмплои.
   * @returns Локатор заголовка.
   */
  get registrationHeader(): Locator {
    return this.employeeConfirmation.locator('.public-content__header-text');
  }

  /**
   * Находит поле "Email" страницы регистрации эмплои.
   * @returns Локатор поля.
   */
  get confirmationEmailInput(): Locator {
    return this.employeeConfirmation.locator('input[name="email"]');
  }

  /**
   * Находит поле "First name" страницы регистрации эмплои.
   * @returns Локатор поля.
   */
  get confirmationFirstNameInput(): Locator {
    return this.employeeConfirmation.locator('input[name="firstName"]');
  }

  /**
   * Находит поле "Last name" страницы регистрации эмплои.
   * @returns Локатор поля.
   */
  get confirmationLastNameInput(): Locator {
    return this.employeeConfirmation.locator('input[name="lastName"]');
  }

  /**
   * Находит поле "Phone" ("Contact phone") страницы регистрации эмплои.
   * @returns Локатор поля.
   */
  get confirmationPhoneInput(): Locator {
    return this.employeeConfirmation.locator('app-phone-formats input[type="tel"]');
  }

  /**
   * Находит сообщение об успешной регистрации эмплои ("You've successfully completed the registration").
   * @returns Локатор сообщения.
   */
  get confirmationCompletedMessage(): Locator {
    return this.page.getByText(data.texts.completed).first();
  }

  /**
   * Preconditions: техник кейса с ожидающим приглашением эмплои от "AA-900037 company" авторизован
   * в портале техника со своим аккаунтом; открыта страница "Customers".
   */
  override async prepareCase(): Promise<void> {
    this.party = data.user;
    this.employeeEmail = await this.selectTechnicianEmail();
    this.party = data.company;
    this.companyEmail = await this.selectTechnicianEmail();
    await this.sendCaseInvitation();
    this.party = data.user;
    this.email = this.employeeEmail;
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Подготовка: вход техника кейса не удался: ${code}`);
    await this.openTechnicianPortal();
    await this.openCustomers();
    await this.closeSwitchAppsHint();
  }

  /** Компания приглашает техника кейса через "Invite employee" → "INVITE EMPLOYEE" → "Send invitation". */
  async sendCaseInvitation(): Promise<void> {
    await this.openTechnicianPortal();
    const invitation = new CaseInvitation(this.page, this.employeeEmail);
    this.invitations.push(invitation);
    await invitation.openManageEmployees();
    await invitation.openInviteModal();
    await invitation.fillInvitee();
    await invitation.sendInvitation();
  }

  /**
   * Читает аккаунт эмплои техника кейса в пригласившей компании из operation/info.
   * @returns Аккаунт эмплои либо undefined, если его нет.
   */
  async readEmployeeAccount(): Promise<UserAccount | undefined> {
    const info = await this.readAccountInfo();
    return (info.realms ?? [])
      .flatMap((realm) => (realm.userAccounts ?? []) as UserAccount[])
      .find(
        (account) =>
          account.roleRealm?.alias === data.employeeRole &&
          account.masterSignature === data.companyName,
      );
  }

  /**
   * Проверяет, что аккаунт эмплои техника кейса в пригласившей компании подтверждён (isConfirmed).
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  checkEmployeeConfirmed(expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить подтверждение аккаунта эмплои [роль=${data.employeeRole}, компания=${data.companyName}]`,
      async () => {
        await expect
          .poll(async () => (await this.readEmployeeAccount())?.isConfirmed, {
            message: 'isConfirmed аккаунта эмплои пригласившей компании (operation/info)',
            timeout: data.portalLoadTimeoutMs,
          })
          .toBe(true);
      },
      expectedResult,
    );
  }

  /**
   * Шаг 7: нажимает "Submit", принимает юридические документы, если стенд их показывает,
   * и дожидается портала или сообщения об успешной регистрации.
   */
  async submitEmployeeConfirmation(): Promise<void> {
    await this.waitForClickDelay();
    await this.click(this.inviteSubmitButton);
    const done = this.customersLink.or(this.confirmationCompletedMessage);
    for (const next of [this.renderedLegalDocumentFrame, this.privacyTitle]) {
      await done.or(next).first().waitFor({ timeout: data.portalLoadTimeoutMs });
      if (await done.first().isVisible()) break;
      await this.confirmLegalDocument();
    }
    await test.step(`Дождаться страницы после подтверждения [адрес=${data.customersUrl}]`, async () => {
      await done.first().waitFor({ timeout: data.portalLoadTimeoutMs });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
  }

  /**
   * Cleanup: в сессии пригласившей компании удаляет эмплои техника кейса ("Delete employee" → "Delete"),
   * затем удаляет письма-приглашения и письма подтверждения кейса.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (this.companyEmail && this.invitations.length > 0) await this.deleteCaseEmployee();
    } finally {
      for (const invitation of this.invitations) await invitation.deleteInviteMails();
      await this.cleanCase();
    }
  }

  /** Входит пригласившей компанией и удаляет строку техника кейса на странице "Manage Employees". */
  async deleteCaseEmployee(): Promise<void> {
    this.party = data.company;
    this.email = this.companyEmail;
    const code = await this.submitLogin(this.companyEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Cleanup: вход пригласившей компании не удался: ${code}`);
    await this.openTechnicianPortal();
    const invitation = new CaseInvitation(this.page, this.employeeEmail);
    await invitation.openManageEmployees();
    if (await invitation.employeeRow.isVisible()) await invitation.deleteInvite();
  }

  /**
   * Сценарий AA-900037-001: "Roles Shared with Me" показывает "Accept invitation" у пункта
   * "Employee at <компания>"; кнопка открывает "Fill in to complete the registration" с нередактируемым Email;
   * "Submit" с First name, Last name и Phone подтверждает аккаунт эмплои и открывает "Customers" компании.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInvitationAccept({
    employeeInvitationAcceptPage: roles,
    expectedResult,
  }: EmployeeInvitationAcceptFixtures): Promise<void> {
    // Шаг 1: открыть левое боковое меню.
    await roles.openSidebar();
    // Шаг 2: выбрать "Roles Shared with Me".
    await roles.click(roles.rolesSharedWithMeToggle);
    await roles.checkText(
      roles.pendingEmployeeText,
      data.pendingItemText,
      data.expected.acceptShown,
    );
    await roles.checkVisibility(roles.acceptInvitationButton, data.expected.acceptShown);
    // Шаг 3: нажать "Accept invitation" рядом с "Employee at AA-900037 company".
    await roles.click(roles.acceptInvitationButton);
    await roles.registrationHeader.waitFor({ timeout: data.portalLoadTimeoutMs });
    await roles.checkText(
      roles.registrationHeader,
      data.texts.registrationHeader,
      data.expected.registrationOpened,
    );
    await roles.checkValue(
      roles.confirmationEmailInput,
      roles.employeeEmail,
      data.expected.emailReadOnly,
    );
    await roles.checkEditable(
      roles.confirmationEmailInput,
      { not: true },
      data.expected.emailReadOnly,
    );
    for (const input of [
      roles.confirmationFirstNameInput,
      roles.confirmationLastNameInput,
      roles.confirmationPhoneInput,
    ])
      await roles.checkEditable(input, {}, data.expected.fieldsEditable);
    // Шаги 4–6: ввести "First name", "Last name" и "Phone".
    await roles.fill(roles.confirmationFirstNameInput, data.invitee.firstName);
    await roles.fill(roles.confirmationLastNameInput, data.invitee.lastName);
    await roles.fill(roles.confirmationPhoneInput, data.invitee.phone);
    // Шаг 7: нажать "Submit".
    await roles.submitEmployeeConfirmation();
    await roles.checkEmployeeConfirmed(data.expected.employeeConfirmed);
    await roles.checkUrl(roles.page, data.customersUrl, {}, data.expected.companyCustomers);
    await roles.checkVisibility(roles.customersList, data.expected.companyCustomers);
    await roles.checkCurrentAccount(
      data.employeeRole,
      data.companyName,
      data.expected.companyCustomers,
    );
    await roles.checkText(roles.portalTitle, data.employeePortalTitle, expectedResult);
  }
}
