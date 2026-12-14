import {
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { EMPLOYEE_ACCESS_REVOKED as data } from '../testdata/employeeAccessRevoked.w6.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeAccessRevokedFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeAccessRevokedFixtures.js').test>[2]
>[0];

/**
 * "Manage Employees" пригласившей компании кейса: приглашение техника кейса эмплои, список "Status",
 * чекбокс "Show not active" и удаление эмплои.
 */
class CaseEmployee extends EmployeeInvitePage {
  /** Число строк эмплои кейса в последнем прочитанном ответе списка. */
  caseRowCount = 0;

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

  /**
   * Находит чекбокс "Show not active".
   * @returns Локатор поля чекбокса.
   */
  get showNotActiveCheckbox(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter input[type="checkbox"]');
  }

  /**
   * Находит подпись чекбокса "Show not active" (по ней переключается чекбокс).
   * @returns Локатор подписи.
   */
  get showNotActiveLabel(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter label');
  }

  /**
   * Находит список "Status" в строке эмплои кейса.
   * @returns Локатор списка.
   */
  get statusDropdown(): Locator {
    return this.employeeRow.locator('app-dropdown');
  }

  /**
   * Находит пункт открытого списка "Status" в строке эмплои кейса.
   * @param status Текст пункта.
   * @returns Локатор пункта.
   */
  getStatusOption(status: string): Locator {
    return this.statusDropdown
      .locator('app-dropdown-item')
      .filter({ hasText: new RegExp(`^\\s*${status}\\s*$`) });
  }

  /** Вводит имя "AA900039", фамилию "Employee" и Email техника кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /** Устанавливает чекбокс "Show not active" и читает обновлённый список эмплои. */
  async selectShowNotActive(): Promise<void> {
    await this.waitFor(this.showNotActiveLabel);
    if (await this.showNotActiveCheckbox.isChecked()) return;
    const list = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.employeeListRequest),
    );
    await this.waitForRenderedClickDelay(this.showNotActiveLabel);
    await this.click(this.showNotActiveLabel);
    await this.readEmployeeList(await list);
    await this.checkCheckbox(this.showNotActiveCheckbox);
  }

  /** Выбирает "Not active" в списке "Status" строки эмплои кейса и дожидается сохранения статуса. */
  async selectNotActiveStatus(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitForRenderedClickDelay(this.statusDropdown);
    await this.click(this.statusDropdown);
    const option = this.getStatusOption(data.texts.notActive);
    await this.waitForRenderedClickDelay(option);
    const saved = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.statusRequest),
    );
    await this.click(option);
    const response = await saved;
    if (!response.ok())
      throw new Error(
        `Подготовка: ${data.statusRequest.method} ${data.statusRequest.path}: HTTP ${response.status()}`,
      );
  }

  /** Удаляет строку эмплои кейса (с учётом неактивных), если она есть в списке "Manage Employees". */
  async deleteCaseEmployee(): Promise<void> {
    await this.openManageEmployees();
    await this.selectShowNotActive();
    if (this.caseRowCount > 0) await this.deleteInvite();
  }

  /**
   * Запоминает идентификаторы строк и число строк эмплои кейса из ответа списка.
   * @param response Ответ GET /api/companyEmployee/list.
   */
  override async readEmployeeList(response: Response): Promise<void> {
    await super.readEmployeeList(response);
    const body = (await response.json().catch(() => ({}))) as unknown;
    this.caseRowCount = this.collectEmployeeRows(body).filter(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    ).length;
  }
}

/**
 * Боковое меню "Roles Shared with Me" тестового техника кейса AA-900039-001.
 * Preconditions через web и IMAP регистрируют техника "AA-900039 tech" и пригласившую компанию
 * "AA-900039 owner" (оба с меткой прогона); компания приглашает техника эмплои, техник принимает
 * приглашение через "Accept invitation", возвращается в свою компанию и открывает "Customers";
 * затем компания во второй браузерной сессии переводит эмплои в "Not active" (страница техника
 * не перезагружается, поэтому пункт роли ещё отображается). Сценарий выбирает роль, закрывает
 * "Access revoked" и повторно открывает "Roles Shared with Me". Cleanup в сессии компании удаляет эмплои.
 */
export class EmployeeAccessRevokedPage extends PortalSwitchPage {
  /** Браузер теста: в нём открывается вторая сессия пригласившей компании. */
  browser: Browser | undefined;

  /** Email пригласившей компании. */
  ownerEmail = '';

  /** Контекст второй браузерной сессии пригласившей компании. */
  private ownerContext: BrowserContext | undefined;

  /** "Manage Employees" пригласившей компании во второй сессии. */
  private ownerEmployees: CaseEmployee | undefined;

  /** Приглашения техника кейса, письма которых удаляются в Cleanup. */
  private readonly invitations: CaseEmployee[] = [];

  /**
   * Находит видимый пункт роли эмплои "Employee at <компания>" раскрытого "Roles Shared with Me".
   * @returns Локатор пункта.
   */
  get employeeRoleItem(): Locator {
    return this.page.locator('li.account-item:visible').filter({ hasText: data.employeeItemText });
  }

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
   * Находит кнопку "Accept invitation" пункта с ожидающим приглашением.
   * @returns Локатор кнопки.
   */
  get acceptInvitationButton(): Locator {
    return this.pendingEmployeeItem
      .locator('.accept-invite')
      .filter({ hasText: data.texts.acceptInvitation });
  }

  /**
   * Находит выпадающий блок "Roles Shared with Me" (класс open — раскрыт).
   * @returns Локатор блока.
   */
  get rolesSharedWithMeDropdown(): Locator {
    return this.page.locator('div.dropdown').filter({ has: this.rolesSharedWithMeToggle });
  }

  /**
   * Находит видимый текст "If you accept a role in the future, you will be able to switch to the role here.".
   * @returns Локатор текста.
   */
  get noRolesPlaceholder(): Locator {
    return this.page.locator('li.account-item:visible .account-item-empty');
  }

  /**
   * Находит заголовок модального окна "Access revoked".
   * @returns Локатор заголовка.
   */
  get accessRevokedTitle(): Locator {
    return this.page
      .locator('app-info-modal app-modal-title, .modal-dialog .modal-title')
      .filter({ hasText: data.texts.accessRevoked });
  }

  /**
   * Находит кнопку закрытия модального окна "Access revoked".
   * @returns Локатор кнопки.
   */
  get accessRevokedCloseButton(): Locator {
    return this.page
      .locator('app-info-modal app-modal-footer app-button, .modal-dialog .modal-footer button')
      .first();
  }

  /**
   * Находит страницу регистрации эмплои "Fill in to complete the registration".
   * @returns Локатор страницы.
   */
  get employeeConfirmation(): Locator {
    return this.page.locator('app-employee-confirmation');
  }

  /**
   * Находит поле страницы регистрации эмплои по имени.
   * @param name Атрибут name поля.
   * @returns Локатор поля.
   */
  getConfirmationInput(name: string): Locator {
    return this.employeeConfirmation.locator(`input[name="${name}"]`);
  }

  /**
   * Находит поле "Phone" страницы регистрации эмплои.
   * @returns Локатор поля.
   */
  get confirmationPhoneInput(): Locator {
    return this.employeeConfirmation.locator('app-phone-formats input[type="tel"]');
  }

  /**
   * Находит сообщение об успешной регистрации эмплои.
   * @returns Локатор сообщения.
   */
  get confirmationCompletedMessage(): Locator {
    return this.page.getByText(data.texts.completed).first();
  }

  /**
   * Preconditions: тестовый техник с принятой ролью эмплои "AA-900039 owner" авторизован в своей
   * компании на "Customers"; во второй сессии компания перевела эмплои в "Not active".
   */
  override async prepareCase(): Promise<void> {
    this.party = data.user;
    this.employeeEmail = await this.selectTechnicianEmail();
    this.party = data.owner;
    this.ownerEmail = await this.selectTechnicianEmail();
    await this.sendCaseInvitation();
    this.party = data.user;
    this.email = this.employeeEmail;
    await EmployeeAccessRevokedPage.logInToPortal(this, this.employeeEmail, 'техника кейса');
    await this.openTechnicianPortal();
    await this.selectOwnAccount(data.roles.technician);
    await this.openCustomers();
    await this.confirmCaseInvitation();
    await this.selectOwnAccount(data.roles.technician);
    await this.openCustomers();
    await this.closeSwitchAppsHint();
    await this.disableCaseEmployee();
  }

  /**
   * Компания приглашает техника кейса через "Invite employee" → "INVITE EMPLOYEE" → "Send invitation";
   * строка прошлого прогона удаляется перед новым приглашением.
   */
  async sendCaseInvitation(): Promise<void> {
    await this.openTechnicianPortal();
    const invitation = new CaseEmployee(this.page, this.employeeEmail);
    this.invitations.push(invitation);
    await invitation.deleteCaseEmployee();
    await invitation.openManageEmployees();
    await invitation.openInviteModal();
    await invitation.fillInvitee();
    await invitation.sendInvitation();
  }

  /**
   * Техник в "Roles Shared with Me" нажимает "Accept invitation", вводит First name, Last name и Phone,
   * нажимает "Submit" (и принимает юридические документы, если стенд их показывает).
   */
  async confirmCaseInvitation(): Promise<void> {
    await this.openSidebar();
    await this.click(this.rolesSharedWithMeToggle);
    await this.click(this.acceptInvitationButton);
    await this.getConfirmationInput('firstName').waitFor({ timeout: data.portalLoadTimeoutMs });
    await this.fill(this.getConfirmationInput('firstName'), data.invitee.firstName);
    await this.fill(this.getConfirmationInput('lastName'), data.invitee.lastName);
    await this.fill(this.confirmationPhoneInput, data.invitee.phone);
    await this.waitForClickDelay();
    await this.click(this.inviteSubmitButton);
    const done = this.customersLink.or(this.confirmationCompletedMessage);
    for (const next of [this.renderedLegalDocumentFrame, this.privacyTitle]) {
      await done.or(next).first().waitFor({ timeout: data.portalLoadTimeoutMs });
      if (await done.first().isVisible()) break;
      await this.confirmLegalDocument();
    }
    await this.waitForPortal(this.customersLink);
    await this.checkCurrentRole(data.roles.technicianEmployee);
  }

  /**
   * Во второй браузерной сессии компания открывает "Manage Employees" и выбирает "Not active"
   * в списке "Status" строки эмплои техника кейса.
   */
  async disableCaseEmployee(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для сессии компании');
    this.ownerContext = await this.browser.newContext();
    const ownerPage = await this.ownerContext.newPage();
    const owner = new PortalSwitchPage(ownerPage, data.readEnv('WEB_BASE_URL'));
    owner.party = data.owner;
    owner.email = this.ownerEmail;
    await EmployeeAccessRevokedPage.logInToPortal(owner, this.ownerEmail, 'пригласившей компании');
    await owner.openTechnicianPortal();
    this.ownerEmployees = new CaseEmployee(ownerPage, this.employeeEmail);
    await this.ownerEmployees.openManageEmployees();
    await this.ownerEmployees.selectNotActiveStatus();
  }

  /**
   * Подготовка: входит в AA web и дожидается онбординга или портала. Под нагрузкой стенд после успешного
   * входа иногда сбрасывает сессию и возвращает форму входа — тогда вход выполняется ещё раз.
   * @param portal Страница участника кейса.
   * @param email Адрес входа.
   * @param who Участник кейса для сообщения об ошибке.
   */
  static async logInToPortal(portal: PortalSwitchPage, email: string, who: string): Promise<void> {
    const loaded = portal.storeLinks.first().or(portal.customersLink).or(portal.logsLink).first();
    for (let attempt = 1; attempt <= data.loginAttempts; attempt++) {
      const code = await portal.submitLogin(email);
      if (code !== data.loginCodes.ok)
        throw new Error(`Подготовка: вход ${who} не удался: ${code}`);
      await loaded
        .or(portal.loginEmailInput)
        .first()
        .waitFor({ timeout: data.portalLoadTimeoutMs });
      if (await loaded.isVisible()) return;
    }
    throw new Error(`Подготовка: стенд возвращает форму входа после входа ${who}`);
  }

  /**
   * Открывает страницу стенда с ожиданием загрузки портала: под нагрузкой стенд отдаёт страницы дольше минуты.
   * @param path Путь страницы стенда.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.readEnv('WEB_BASE_URL')).href, {
        timeout: data.portalLoadTimeoutMs,
      });
    });
  }

  /**
   * Дожидается появления кнопки и задержки app-button после её отрисовки (в браузерном времени).
   * @param button Кнопка, которую предстоит нажать.
   */
  async waitForRenderedClickDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки после отрисовки [мс=${data.buttonClickDelayMs}]`, async () => {
      const renderedAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        renderedAt + data.buttonClickDelayMs,
      );
    });
  }

  /** Открывает "Roles Shared with Me" заново: сворачивает раскрытый блок и раскрывает его. */
  async openRolesSharedWithMe(): Promise<void> {
    await this.openSidebar();
    if ((await this.rolesSharedWithMeDropdown.getAttribute('class'))?.includes('open')) {
      await this.click(this.rolesSharedWithMeToggle);
      await this.checkClass(this.rolesSharedWithMeDropdown, /^(?!.*\bopen\b)/);
    }
    await this.click(this.rolesSharedWithMeToggle);
    await this.checkClass(this.rolesSharedWithMeDropdown, /\bopen\b/);
  }

  /**
   * Cleanup: в сессии пригласившей компании устанавливает "Show not active" и удаляет эмплои
   * ("Delete employee" → "Delete"), закрывает её; затем выходит из сессии техника и удаляет письма кейса.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      if (this.ownerEmployees) await this.ownerEmployees.deleteCaseEmployee();
      else if (this.invitations.length > 0) await this.deleteEmployeeAsOwner();
    } finally {
      await this.ownerContext?.close();
      for (const invitation of this.invitations) await invitation.deleteInviteMails();
      await super.cleanUpCase();
    }
  }

  /** Входит пригласившей компанией на странице теста и удаляет строку техника кейса (сбой до деактивации). */
  async deleteEmployeeAsOwner(): Promise<void> {
    this.party = data.owner;
    this.email = this.ownerEmail;
    const code = await this.submitLogin(this.ownerEmail);
    if (code !== data.loginCodes.ok)
      throw new Error(`Cleanup: вход пригласившей компании не удался: ${code}`);
    await this.openTechnicianPortal();
    await new CaseEmployee(this.page, this.employeeEmail).deleteCaseEmployee();
  }

  /**
   * Сценарий AA-900039-001: выбор роли эмплои, деактивированной пригласившей компанией, показывает
   * "Access revoked"; после закрытия окна роль отсутствует в "Roles Shared with Me", где отображается
   * текст-плейсхолдер.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAccessRevoked({
    employeeAccessRevokedPage: roles,
    expectedResult,
  }: EmployeeAccessRevokedFixtures): Promise<void> {
    // Шаг 1: открыть левое боковое меню.
    await roles.openSidebar();
    // Шаг 2: выбрать "Roles Shared with Me".
    await roles.click(roles.rolesSharedWithMeToggle);
    // Шаг 3: выбрать пункт "Employee at AA-900039 owner".
    await roles.click(roles.employeeRoleItem);
    await roles.accessRevokedTitle.waitFor({ timeout: data.portalLoadTimeoutMs });
    await roles.checkVisibility(roles.accessRevokedTitle, data.expected.accessRevoked);
    // Шаг 4: закрыть модальное окно "Access revoked".
    await roles.waitForRenderedClickDelay(roles.accessRevokedCloseButton);
    await roles.click(roles.accessRevokedCloseButton);
    await roles.waitFor(roles.accessRevokedTitle, 'hidden');
    // Шаг 5: повторно открыть "Roles Shared with Me".
    await roles.openRolesSharedWithMe();
    await roles.checkElementCount(roles.employeeRoleItem, 0, data.expected.roleAbsent);
    await roles.checkText(roles.noRolesPlaceholder, data.texts.noRolesPlaceholder, expectedResult);
  }
}
