import { test, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_DELETED_ROLE as data } from '../testdata/employeeDeletedRole.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.js';
import { PortalSwitchPage } from './PortalSwitchPage.w8.js';

type EmployeeDeletedRoleFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeDeletedRoleFixtures.js').test>[2]
>[0];

/** "Manage Employees" пригласившей компании: приглашение техника кейса эмплои и удаление эмплои. */
class CaseEmployer extends EmployeeInvitePage {
  /**
   * Связывает "Manage Employees" с браузерной страницей компании и адресом техника кейса.
   * @param page Браузерная страница теста.
   * @param employeeEmail Адрес техника кейса.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит пункт удаления открытого меню 3dot: "Delete employee" у принятого приглашения.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee);
  }

  /** Вводит "First name", "Last name" и "Email" техника кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Кейс AA-900038-001 глазами техника "AA-900038 tech", роль эмплои которого удалила компания "AA-900038 owner".
 * Preconditions через web и IMAP регистрируют обоих техников, компания приглашает техника эмплои, техник
 * принимает приглашение кнопкой "Accept invitation" и возвращается в свою компанию, компания удаляет эмплои;
 * техник входит в свой аккаунт на "Customers". Сценарий выбирает удалённую роль в "Roles Shared with Me",
 * закрывает окно "Account deleted" и проверяет, что роли в списке больше нет.
 * Cleanup выходит из аккаунта и удаляет письма подтверждения кейса.
 */
export class EmployeeDeletedRolePage extends PortalSwitchPage {
  /** Email пригласившей компании. */
  ownerEmail = '';

  /** Страница кейса пригласившей компании в отдельном контексте браузера. */
  ownerSession?: EmployeeDeletedRolePage;

  /**
   * Находит загруженный (не скрытый ng-hide) пункт "Employee at AA-900038 owner" активной роли эмплои;
   * пока боковое меню закрыто, пункт не виден, но присутствует в DOM.
   * @returns Локатор пункта.
   */
  get loadedEmployeeAtOwnerItem(): Locator {
    return this.page
      .locator('li.account-item:not(.ng-hide)')
      .filter({ hasText: data.employeeAtOwnerText })
      .filter({ hasNot: this.page.locator('.accept-invite') });
  }

  /**
   * Находит раскрытый пункт "Roles Shared with Me" бокового меню.
   * @returns Локатор раскрытого пункта.
   */
  get openedRolesSharedWithMe(): Locator {
    return this.page.locator('.dropdown.open').filter({ has: this.rolesSharedWithMeToggle });
  }

  /**
   * Находит видимый пункт "Employee at AA-900038 owner" в "Roles Shared with Me".
   * @returns Локатор пункта.
   */
  override get employeeAtOwnerItem(): Locator {
    return this.page
      .locator('li.account-item:visible')
      .filter({ hasText: data.employeeAtOwnerText });
  }

  /**
   * Находит кнопку "Accept invitation" пункта роли пригласившей компании.
   * @returns Локатор кнопки.
   */
  get acceptInvitationButton(): Locator {
    return this.employeeAtOwnerItem.locator('.accept-invite');
  }

  /**
   * Находит текст "If you accept a role in the future…" раскрытого "Roles Shared with Me".
   * @returns Локатор текста.
   */
  get noRolesPlaceholder(): Locator {
    return this.openedRolesSharedWithMe.locator('.account-item-empty');
  }

  /**
   * Находит заголовок модального окна "Account deleted".
   * @returns Локатор заголовка.
   */
  get accountDeletedTitle(): Locator {
    return this.page
      .locator('app-info-modal app-modal-title')
      .filter({ hasText: data.texts.accountDeleted });
  }

  /**
   * Находит кнопку закрытия окна "Account deleted" в его подвале.
   * @returns Локатор кнопки.
   */
  get accountDeletedCloseButton(): Locator {
    return this.page
      .locator('app-info-modal')
      .filter({
        has: this.page.locator('app-modal-title').filter({ hasText: data.texts.accountDeleted }),
      })
      .locator('app-modal-footer app-button');
  }

  /**
   * Находит страницу принятия приглашения "Fill in to complete the registration".
   * @returns Локатор страницы.
   */
  get employeeConfirmation(): Locator {
    return this.page.locator('app-employee-confirmation');
  }

  /**
   * Находит поле страницы принятия приглашения по имени.
   * @param name Атрибут name поля.
   * @returns Локатор поля.
   */
  getConfirmationInput(name: 'firstName' | 'lastName'): Locator {
    return this.employeeConfirmation.locator(`input[name="${name}"]`);
  }

  /**
   * Находит поле "Phone" страницы принятия приглашения.
   * @returns Локатор поля.
   */
  get confirmationPhoneInput(): Locator {
    return this.employeeConfirmation.locator(
      'app-phone-formats[formcontrolname="phone"] input[type="tel"]',
    );
  }

  /**
   * Находит кнопку "Submit" страницы принятия приглашения.
   * @returns Локатор кнопки.
   */
  get confirmationSubmitButton(): Locator {
    return this.employeeConfirmation.locator('app-button').filter({ hasText: data.texts.submit });
  }

  /**
   * Preconditions: роль эмплои техника кейса удалена пригласившей компанией; техник авторизован
   * в своём аккаунте, открыта страница "Customers".
   */
  override async prepareCase(): Promise<void> {
    this.party = data.user;
    this.employeeEmail = await this.selectTechnicianEmail();
    // Пригласившая компания работает в отдельном контексте браузера: сессия техника остаётся открытой,
    // пока компания удаляет эмплои (после нового входа техника удалённой роли в списке уже нет).
    const owner = await this.openOwnerSession();
    owner.party = data.owner;
    this.ownerEmail = await owner.selectTechnicianEmail();
    owner.email = this.ownerEmail;
    const employer = new CaseEmployer(owner.page, this.employeeEmail);
    await owner.sendCaseInvitation(employer);
    await this.logInAsParty(this.employeeEmail);
    await this.confirmInvitation();
    await this.selectOwnAccount(data.roles.technician);
    await this.openCustomers();
    await this.waitFor(this.loadedEmployeeAtOwnerItem, 'attached');
    await employer.openManageEmployees();
    await employer.deleteInvite();
    await this.closeSwitchAppsHint();
  }

  /**
   * Открывает отдельный контекст браузера для пригласившей компании.
   * @returns Страница кейса в контексте компании.
   */
  async openOwnerSession(): Promise<EmployeeDeletedRolePage> {
    const browser = this.page.context().browser();
    if (!browser) throw new Error('Подготовка: нет браузера для контекста пригласившей компании');
    const context = await browser.newContext();
    this.ownerSession = new EmployeeDeletedRolePage(
      await context.newPage(),
      data.readEnv('WEB_BASE_URL'),
    );
    return this.ownerSession;
  }

  /**
   * Cleanup: удаление роли по кейсу не откатывается; закрывает контекст пригласившей компании,
   * выходит из аккаунта техника и удаляет письма подтверждения обоих участников.
   */
  override async cleanUpCase(): Promise<void> {
    const owner = this.ownerSession;
    if (owner) {
      await owner.cleanCase();
      await owner.page.context().close();
    }
    await super.cleanUpCase();
  }

  /**
   * Пригласившая компания приглашает техника кейса через окно "INVITE EMPLOYEE" страницы "Manage Employees".
   * @param employer "Manage Employees" пригласившей компании.
   */
  async sendCaseInvitation(employer: CaseEmployer): Promise<void> {
    await this.openTechnicianPortal();
    await employer.openManageEmployees();
    await employer.openInviteModal();
    await employer.fillInvitee();
    await employer.sendInvitation();
  }

  /**
   * Входит участником кейса и открывает портал техника.
   * @param email Email участника.
   */
  async logInAsParty(email: string): Promise<void> {
    this.email = email;
    const code = await this.submitLogin(email);
    if (code !== data.loginCodes.ok)
      throw new Error(`Подготовка: вход участника кейса не удался: ${code}`);
    await this.openTechnicianPortal();
  }

  /**
   * Техник кейса принимает приглашение: "Roles Shared with Me" → "Accept invitation", на странице
   * "Fill in to complete the registration" вводит "First name", "Last name", "Phone" и нажимает "Submit",
   * принимая показанные стендом юридические документы.
   */
  async confirmInvitation(): Promise<void> {
    await this.openSidebar();
    await this.click(this.rolesSharedWithMeToggle);
    await this.click(this.acceptInvitationButton);
    await this.waitForRoute(data.routes.employeeConfirmation);
    await this.waitForRenderedDelay(this.confirmationSubmitButton);
    await this.fill(this.getConfirmationInput('firstName'), data.invitee.firstName);
    await this.fill(this.getConfirmationInput('lastName'), data.invitee.lastName);
    await this.fill(this.confirmationPhoneInput, data.invitee.phone);
    const confirmed = this.page.waitForResponse(
      (r: Response) => this.isRequest(r, data.confirmEmployeeRequest),
      { timeout: data.portalLoadTimeoutMs },
    );
    await this.click(this.confirmationSubmitButton);
    // "Submit" может открыть "Terms of Use" и "Privacy Policy" перед подтверждением роли.
    for (;;) {
      const next = await Promise.race([
        confirmed.then(() => 'confirmed'),
        this.renderedLegalDocumentFrame
          .waitFor({ timeout: data.portalLoadTimeoutMs })
          .then(() => 'legal')
          .catch(() => 'absent'),
      ]);
      if (next !== 'legal') break;
      await this.confirmLegalDocument();
    }
    const response =
      await test.step(`Дождаться подтверждения эмплои [запрос=${data.confirmEmployeeRequest.path}]`, () =>
        confirmed);
    if (!response.ok())
      throw new Error(`Подготовка: подтверждение эмплои отклонено: HTTP ${response.status()}`);
    await this.checkAccountRole(data.roles.technicianEmployee);
    await this.openTechnicianPortal();
  }

  /**
   * Дожидается появления кнопки и задержки app-button после её отрисовки: более ранний клик теряется.
   * @param button Кнопка, которую предстоит нажать.
   */
  async waitForRenderedDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки после отрисовки [мс=${data.buttonClickDelayMs}]`, async () => {
      const renderedAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        renderedAt + data.buttonClickDelayMs,
      );
    });
  }

  /** Шаг 2 и 5: раскрывает "Roles Shared with Me", если он ещё не раскрыт. */
  async expandRolesSharedWithMe(): Promise<void> {
    if (!(await this.openedRolesSharedWithMe.isVisible()))
      await this.click(this.rolesSharedWithMeToggle);
    await this.waitFor(this.openedRolesSharedWithMe);
  }

  /** Шаг 4: закрывает окно "Account deleted" кнопкой окна и дожидается его закрытия. */
  async closeAccountDeletedModal(): Promise<void> {
    await this.waitForRenderedDelay(this.accountDeletedCloseButton);
    await this.click(this.accountDeletedCloseButton);
    await this.waitFor(this.accountDeletedTitle, 'hidden');
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
  }

  /**
   * Сценарий AA-900038-001: выбор роли эмплои, удалённой пригласившей компанией, показывает окно
   * "Account deleted"; после его закрытия роли в "Roles Shared with Me" нет, отображается текст пустого списка.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDeletedRoleRemoved({
    employeeDeletedRolePage: roles,
    expectedResult,
  }: EmployeeDeletedRoleFixtures): Promise<void> {
    // Шаг 1: открыть левое боковое меню.
    await roles.openSidebar();
    // Шаг 2: выбрать "Roles Shared with Me".
    await roles.expandRolesSharedWithMe();
    // Шаг 3: выбрать пункт "Employee at AA-900038 owner".
    await roles.click(roles.employeeAtOwnerItem);
    await roles.checkVisibility(roles.accountDeletedTitle, data.expected.accountDeletedModal);
    // Шаг 4: закрыть модальное окно "Account deleted".
    await roles.closeAccountDeletedModal();
    // Шаг 5: повторно открыть "Roles Shared with Me".
    await roles.openSidebar();
    await roles.expandRolesSharedWithMe();
    await roles.checkElementCount(roles.employeeAtOwnerItem, 0, data.expected.roleAbsent);
    await roles.checkText(roles.noRolesPlaceholder, data.texts.noRolesPlaceholder, expectedResult);
  }
}
