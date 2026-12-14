import { test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import { EMPLOYEE_STATUS_SCOPE as data } from '../testdata/employeeStatusScope.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';
import { CaseEmployeeAccount } from './EmployeeSupportedVehiclesPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.js';

type EmployeeStatusScopeFixtures = Parameters<
  Parameters<typeof import('../testdata/employeeStatusScopeFixtures.js').test>[2]
>[0];

/** Нужные кейсу поля строки ответа GET /api/companyEmployee/list. */
type EmployeeRecord = { email?: string; status?: string };

/**
 * "Manage Employees" техника A для эмплои кейса: поиск строки по Email, список "Status", чекбокс
 * "Show not active", приглашение с приёмом по письму и удаление своего эмплои.
 */
class CaseEmployer extends EmployeeInvitePage {
  /** Статус эмплои кейса из последнего прочитанного списка (undefined — строки нет). */
  employeeStatus: string | undefined;

  /**
   * Связывает "Manage Employees" техника A с браузерной страницей теста и адресом эмплои кейса.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного профиля, в котором эмплои принимает приглашение.
   * @param employeeEmail Адрес эмплои кейса с меткой прогона.
   */
  constructor(
    page: Page,
    private readonly browser: Browser,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Находит поле поиска "Search by name, email" списка эмплои.
   * @returns Локатор поля.
   */
  get searchInput(): Locator {
    return this.page.locator('input[formcontrolname="search"]');
  }

  /**
   * Находит чекбокс "Show not active".
   * @returns Локатор поля чекбокса.
   */
  get showNotActiveCheckbox(): Locator {
    return this.page.locator('app-table-filter-checkbox.not-active-filter input[type="checkbox"]');
  }

  /**
   * Находит подпись чекбокса "Show not active" (по ней выполняется клик).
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
   * Находит выбранное значение списка "Status" в строке эмплои кейса.
   * @returns Локатор значения.
   */
  get statusValue(): Locator {
    return this.statusDropdown.locator('app-dropdown-match .content');
  }

  /**
   * Находит пункт "Delete employee" (или "Delete invite") открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  override get deleteInviteMenuItem(): Locator {
    return this.page.getByText(data.texts.deleteEmployee).first();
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

  /** Вводит "First name", "Last name" и "Email" эмплои кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Запоминает идентификаторы строк и статус эмплои кейса из ответа списка.
   * @param response Ответ GET /api/companyEmployee/list.
   */
  override async readEmployeeList(response: Response): Promise<void> {
    await super.readEmployeeList(response);
    const body = (await response.json().catch(() => ({}))) as unknown;
    const record: EmployeeRecord | undefined = this.collectEmployeeRows(body).find(
      (row) => row.email?.toLowerCase() === this.employeeEmail.toLowerCase(),
    );
    // Статус ответа приводится к подписи списка "Status": регистр и пробелы не учитываются.
    const raw = record?.status?.replace(/\s+/g, '').toLowerCase();
    this.employeeStatus =
      Object.values(data.statuses).find(
        (label) => label.replace(/\s+/g, '').toLowerCase() === raw,
      ) ?? record?.status;
  }

  /**
   * Ожидает ответ списка эмплои, отфильтрованного поиском по адресу эмплои кейса.
   * @returns Ответ GET /api/companyEmployee/list.
   */
  waitForEmployeeList(): Promise<Response> {
    return this.waitForResponse(
      this.page,
      (r: Response) =>
        this.isRequest(r, data.employeeListRequest) &&
        new URL(r.url()).searchParams.get(data.searchParam) === this.employeeEmail,
    );
  }

  /**
   * Открывает "Manage Employees" и находит строку эмплои кейса поиском "Search by name, email" по его адресу
   * (список постраничный, поиск сохраняется в адресе страницы).
   */
  async openEmployeeRow(): Promise<void> {
    await this.openManageEmployees();
    await this.waitFor(this.searchInput);
    if ((await this.searchInput.inputValue()) === this.employeeEmail) return;
    const list = this.waitForEmployeeList();
    await this.fill(this.searchInput, this.employeeEmail, { sensitive: true });
    await this.readEmployeeList(await list);
  }

  /**
   * Устанавливает или снимает чекбокс "Show not active" и читает обновлённый список.
   * @param checked Нужное состояние чекбокса.
   */
  async setShowNotActive(checked: boolean): Promise<void> {
    await this.waitFor(this.showNotActiveLabel);
    if ((await this.showNotActiveCheckbox.isChecked()) === checked) return;
    const list = this.waitForEmployeeList();
    await this.click(this.showNotActiveLabel);
    await this.readEmployeeList(await list);
    await this.checkCheckbox(this.showNotActiveCheckbox, { not: !checked });
  }

  /**
   * Выбирает значение в списке "Status" строки эмплои кейса и дожидается сохранения статуса.
   * @param status Текст пункта списка.
   */
  async selectStatus(status: string): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.waitForRenderedClickDelay(this.statusDropdown);
    await this.click(this.statusDropdown);
    await this.waitFor(this.getStatusOption(status));
    const saved = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.statusRequest),
    );
    await this.click(this.getStatusOption(status));
    await this.checkEqual(
      (await saved).ok(),
      true,
      `Успешность ${data.statusRequest.method} ${data.statusRequest.path}`,
    );
    this.employeeStatus = status;
  }

  /**
   * Приглашает эмплои кейса кнопкой "Invite employee" и принимает приглашение по ссылке из письма
   * в отдельном профиле браузера (логин создаётся с паролем TEST_PASSWORD).
   */
  async registerEmployee(): Promise<void> {
    await this.openInviteModal();
    await this.fillInvitee();
    await this.deleteInviteMails();
    await this.sendInvitation();
    const message = await this.waitForInviteMail();
    if (!message)
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${this.mailPollSummary}`);
    const context = await this.browser.newContext();
    try {
      const invitee = new CaseEmployeeAccount(
        await context.newPage(),
        data.readEnv('WEB_BASE_URL'),
      );
      await invitee.confirmInvite(invitee.readInviteUrl(message), this.employeeEmail);
    } finally {
      await context.close();
    }
  }
}

/**
 * Кейс AA-900802-001 глазами техника A и его эмплои с собственным аккаунтом техника "My Technician Account".
 * Preconditions входят техником A, приглашают эмплои с меткой прогона (приём по письму в отдельном профиле
 * браузера) и открывают "Manage Employees" со строкой эмплои в статусе "Active". Сценарий выбирает "Not active",
 * входит эмплои, открывает TECHNICIAN "Access now" и "Roles Shared with Me". Cleanup по кейсу возвращает статус
 * "Active" через "Show not active", затем удаляет своего эмплои и письма ему.
 */
export class EmployeeStatusScopePage extends PortalSwitchPage {
  /** Браузер теста: в нём эмплои принимает приглашение. */
  browser: Browser | undefined;

  /** Номер повтора теста для адреса эмплои. */
  attempt = 0;

  /** "Manage Employees" техника A для эмплои кейса. */
  private employer: CaseEmployer | undefined;

  /**
   * Находит видимые пункты роли эмплои "Employee at <компания>" в "Roles Shared with Me".
   * @returns Локатор пунктов.
   */
  get employeeRoleItems(): Locator {
    return this.page.locator('li.account-item:visible').filter({ hasText: data.texts.employeeAt });
  }

  /**
   * Находит видимый текст "If you accept a role in the future, you will be able to switch to the role here.".
   * @returns Локатор текста.
   */
  get noRolesPlaceholder(): Locator {
    return this.page.locator('li.account-item:visible .account-item-empty');
  }

  /**
   * Находит выпадающий блок "Roles Shared with Me" (класс open — раскрыт).
   * @returns Локатор блока.
   */
  get rolesSharedWithMeDropdown(): Locator {
    return this.page.locator('div.dropdown').filter({ has: this.rolesSharedWithMeToggle });
  }

  /**
   * Находит название собственного аккаунта над "Roles Shared with Me" в боковом меню.
   * @returns Локатор названия.
   */
  get ownAccountName(): Locator {
    return this.ownCompanyItem.locator('.sidebar-item-right');
  }

  /**
   * Возвращает "Manage Employees" техника A, созданную в Preconditions.
   * @returns Страница "Manage Employees" эмплои кейса.
   */
  readEmployer(): CaseEmployer {
    if (!this.employer)
      throw new Error('Preconditions не выполнены: нет страницы "Manage Employees"');
    return this.employer;
  }

  /**
   * Preconditions: техник A авторизован, эмплои кейса приглашён и зарегистрирован по письму (свой аккаунт
   * техника "My Technician Account"), статус "Active"; открыта "Manage Employees" со строкой эмплои.
   */
  override async prepareCase(): Promise<void> {
    if (!this.browser) throw new Error('Подготовка: не передан браузер для приёма приглашения');
    this.employeeEmail = data.buildEmployeeEmail(this.attempt);
    this.email = this.employeeEmail;
    const employer = new CaseEmployer(this.page, this.browser, this.employeeEmail);
    this.employer = employer;
    await this.page.context().clearCookies();
    await employer.logIn();
    await employer.openEmployeeRow();
    await employer.setShowNotActive(true);
    if (employer.employeeStatus !== undefined) {
      // Строка прошлой попытки того же прогона: приглашение отправляется заново.
      await employer.deleteInvite();
      await employer.openEmployeeRow();
    }
    await employer.registerEmployee();
    await employer.openEmployeeRow();
    await employer.setShowNotActive(false);
    if (employer.employeeStatus !== data.statuses.active)
      throw new Error(
        `Подготовка: эмплои кейса не в статусе "Active": ${employer.employeeStatus ?? 'нет строки'}`,
      );
    await this.waitFor(employer.employeeRow);
  }

  /** Шаг 2: выходит из аккаунта техника A через меню пользователя и входит эмплои кейса. */
  async logInAsEmployee(): Promise<void> {
    await this.logOutThroughUserMenu();
    const code = await this.submitLogin(this.employeeEmail);
    if (code !== data.loginCodes.ok) throw new Error(`Вход эмплои кейса не удался: код ${code}`);
    await this.storeLinks.first().waitFor({ timeout: data.portalLoadTimeoutMs });
  }

  /** Шаг 3: на выборе портала нажимает "Access now" в блоке TECHNICIAN и дожидается портала. */
  async openTechnicianAccessNow(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.technicianAccessNowButton);
    await this.waitForPortalUrl(data.portalUrl);
    await this.waitForPortal(this.customersLink);
  }

  /** Шаг 4: раскрывает "Roles Shared with Me" открытого бокового меню. */
  async expandRolesSharedWithMe(): Promise<void> {
    await this.click(this.rolesSharedWithMeToggle);
    await this.checkClass(this.rolesSharedWithMeDropdown, /\bopen\b/);
  }

  /**
   * Cleanup: выходит из аккаунта, входит техником A, на "Manage Employees" устанавливает "Show not active",
   * выбирает эмплои статус "Active" и снимает "Show not active"; затем удаляет своего эмплои и письма ему.
   */
  override async cleanUpCase(): Promise<void> {
    const employer = this.employer;
    try {
      if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Выход из аккаунта не выполнен: ${String(error)}`,
      });
    }
    if (!employer) return;
    try {
      await this.page.context().clearCookies();
      await employer.logIn();
      await employer.openEmployeeRow();
      await employer.setShowNotActive(true);
      if (employer.employeeStatus === data.statuses.notActive)
        await employer.selectStatus(data.statuses.active);
      await employer.setShowNotActive(false);
      if (employer.employeeStatus !== undefined) await employer.deleteInvite();
    } finally {
      await employer.deleteInviteMails();
    }
  }

  /**
   * Сценарий AA-900802-001: статус "Not active" эмплои не мешает войти в его собственный аккаунт техника
   * "My Technician Account", а роль эмплои техника A пропадает из "Roles Shared with Me".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkStatusAppliesToEmployeeAccountOnly({
    employeeStatusScopePage: scope,
    expectedResult,
  }: EmployeeStatusScopeFixtures): Promise<void> {
    const employer = scope.readEmployer();
    // Шаг 1: в строке эмплои в списке "Status" выбрать "Not active".
    await employer.selectStatus(data.statuses.notActive);
    await employer.checkText(
      employer.statusValue,
      data.texts.notActiveStatus,
      data.expected.statusNotActive,
    );
    // Шаг 2: выйти из аккаунта техника и войти эмплои.
    await scope.logInAsEmployee();
    // Шаг 3: на выборе портала нажать "Access now" в блоке TECHNICIAN.
    await scope.openTechnicianAccessNow();
    await scope.checkUrl(scope.page, data.portalUrl, {}, data.expected.ownAccount);
    await scope.checkCurrentRole(data.roles.ownTechnician, data.expected.ownAccount);
    await scope.checkNotEmployeeTitle(data.expected.ownAccount);
    // Шаг 4: в боковом меню раскрыть "Roles Shared with Me".
    await scope.openSidebar();
    await scope.checkText(scope.ownAccountName, data.texts.ownAccount, data.expected.ownAccount);
    await scope.expandRolesSharedWithMe();
    await scope.checkText(
      scope.noRolesPlaceholder,
      data.texts.noRolesPlaceholder,
      data.expected.noEmployeeRole,
    );
    await scope.checkElementCount(scope.employeeRoleItems, 0, expectedResult);
  }
}
