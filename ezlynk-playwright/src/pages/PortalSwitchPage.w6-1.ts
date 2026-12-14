import { test, type Locator, type Page, type Response } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.w2.js';
import { PORTAL_SWITCH as data, type PortalSwitchParty } from '../testdata/portalSwitch.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.w3.w6-1.js';
import { EmployeeReloginPage } from './EmployeeReloginPage.w6-1.js';

type PortalSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/portalSwitchFixtures.w6-1.js').test>[2]
>[0];

/** Аккаунт пользователя из ответа GET /api/web-application/operation/info. */
type UserAccount = {
  masterSignature?: string;
  isConfirmed?: boolean;
  roleRealm?: { alias?: string };
};

/** Ответ GET /api/web-application/operation/info: текущий аккаунт, его компания и все аккаунты. */
type AccountInfo = {
  user?: { roleRealm?: { alias?: string } };
  company?: { name?: string };
  realms?: { userAccounts?: UserAccount[] }[];
};

/** Текущий аккаунт пользователя: алиас роли и название компании. */
type CurrentAccount = { alias: string; company: string };

/**
 * Страницы "Employees" техника-работодателя кейса в портале техника и флит-менеджера:
 * приглашение пользователя кейса эмплои и письмо-приглашение.
 */
class CaseInvite extends EmployeeInvitePage {
  /**
   * Связывает страницу "Employees" с браузерной страницей работодателя и адресом пользователя кейса.
   * @param page Браузерная страница работодателя.
   * @param employeeEmail Адрес пользователя кейса.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /**
   * Ищет письма-приглашения пользователю кейса (с кнопкой "Complete registration"): письмо
   * "Confirm login" недавней регистрации того же адреса приглашением не считается.
   * @returns Найденные письма-приглашения.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter((message) =>
      data.inviteMail.button.test(message.html),
    );
  }

  /** Вводит "First name", "Last name" и "Email" пользователя кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Открывает страницу "Employees" портала флит-менеджера и дожидается списка эмплои.
   * @param baseUrl Адрес стенда.
   */
  async openFleetEmployees(baseUrl: string): Promise<void> {
    const list = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.fleetEmployeeListRequest),
    );
    await test.step(`Открыть страницу стенда [путь=${data.routes.fleetEmployees}]`, async () => {
      await this.page.goto(new URL(data.routes.fleetEmployees, baseUrl).href, {
        timeout: data.portalLoadTimeoutMs,
      });
    });
    await list;
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
  }

  /**
   * Нажимает "Send invitation" в портале флит-менеджера и читает ответ POST приглашения.
   * @returns true, если стенд принял приглашение.
   */
  async sendFleetInvitation(): Promise<boolean> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const response = this.waitForResponse(
      this.page,
      (r: Response) => r.request().method() === 'POST' && /invit/i.test(new URL(r.url()).pathname),
    );
    await this.click(this.sendInvitationButton);
    const result = await response;
    test.info().annotations.push({
      type: 'prep-invite',
      description: `POST ${new URL(result.url()).pathname}: HTTP ${result.status()}`,
    });
    if (result.ok()) await this.waitFor(this.firstNameInput, 'hidden');
    return result.ok();
  }
}

/**
 * Порталы техника и флит-менеджера кейса AA-900035-001 глазами пользователя "AA-900035 tech".
 * Preconditions через web и IMAP готовят пользователя (техник и свой активный флит-менеджер) и работодателя
 * "AA-900035 owner" (техник и флит-менеджер), который приглашает пользователя эмплои в обоих порталах;
 * приглашения принимаются по письмам. Перед шагами в обоих порталах выбирается свой аккаунт (стенд помнит
 * последнюю роль) и открывается "Customers". Сценарий переключает портал меню 9dot и роль боковым меню;
 * Cleanup возвращает пользователя в портал техника со своим аккаунтом и выходит из него.
 */
export class PortalSwitchPage extends EmployeeReloginPage {
  /** Участник кейса, адреса и формы которого использует подготовка: пользователь или работодатель. */
  party: PortalSwitchParty = data.user;

  /** Приглашения пользователя кейса, письма которых удаляются в Cleanup. */
  private readonly caseInvites: CaseInvite[] = [];

  /**
   * Построитель адресов текущего участника кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return this.party.buildEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" текущего участника кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return this.party.technicianForm;
  }

  /**
   * Находит видимую ссылку "Logs" боковой панели портала флит-менеджера.
   * @returns Локатор ссылки.
   */
  get logsLink(): Locator {
    return this.page.locator('a[href="/eld/wp/logs"]:visible').first();
  }

  /**
   * Находит текст окна "EZ LYNK ELD subscription not active".
   * @returns Локатор текста окна.
   */
  get subscriptionModalText(): Locator {
    return this.page.getByText(data.texts.subscriptionNotActive).first();
  }

  /**
   * Находит кнопку "Close" окна "EZ LYNK ELD subscription not active".
   * @returns Локатор кнопки.
   */
  get subscriptionCloseButton(): Locator {
    return this.page
      .locator('app-button:visible')
      .filter({ hasText: data.texts.closeModal })
      .first();
  }

  /**
   * Находит пункт меню 9dot по названию.
   * @param name Название пункта.
   * @returns Локатор пункта.
   */
  getPortalItem(name: RegExp): Locator {
    return this.page
      .locator('.switch-portal-container .switch-portal .portal')
      .filter({ has: this.page.locator('.portal-name', { hasText: name }) });
  }

  /**
   * Находит кнопку открытия левого бокового меню (гамбургер).
   * @returns Локатор кнопки.
   */
  get sidebarToggle(): Locator {
    return this.page.locator('.sidebar-header .sidebar-item-left').first();
  }

  /**
   * Находит контрол своей компании (аватарка или плейсхолдер и название) в левом боковом меню.
   * @returns Локатор контрола.
   */
  get ownCompanyItem(): Locator {
    return this.page.locator('a.sidebar-item[ng-click*="loginAsMainAccount"]');
  }

  /**
   * Находит пункт "Roles Shared with Me" левого бокового меню.
   * @returns Локатор пункта.
   */
  get rolesSharedWithMeToggle(): Locator {
    return this.page
      .locator('a.dropdown-toggle.sidebar-item')
      .filter({ hasText: data.texts.rolesSharedWithMe });
  }

  /**
   * Находит видимый пункт "Employee at AA-900035 owner" раскрытого "Roles Shared with Me".
   * @returns Локатор пункта.
   */
  get employeeAtOwnerItem(): Locator {
    return this.page
      .locator('li.account-item:visible')
      .filter({ hasText: data.texts.employeeAtOwner });
  }

  /**
   * Находит ссылку "Fleet Manager App Information" подменю "Settings" (может быть скрыта в свёрнутом подменю).
   * @returns Локатор ссылки.
   */
  get fleetManagerAppInformationLink(): Locator {
    return this.page
      .locator('a[ng-click*="navigateToFleetManagerPage"]')
      .filter({ hasText: data.texts.fleetManagerAppInformation });
  }

  /**
   * Находит кнопку подтверждения страницы приглашения ("Submit" для существующего логина, "Proceed" для нового).
   * @returns Локатор кнопки.
   */
  get inviteSubmitButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.inviteSubmit });
  }

  /**
   * Находит поле формы "PLEASE FILL IN YOUR ACCOUNT INFO" по имени (первое — блок HOME TERMINAL ADDRESS).
   * @param name Атрибут name поля.
   * @returns Локатор поля.
   */
  getAccountInput(name: string): Locator {
    return this.page.locator(`form input[name="${name}"]`).first();
  }

  /**
   * Находит поле "State/Province" блока HOME TERMINAL ADDRESS.
   * @returns Локатор поля.
   */
  get accountStateInput(): Locator {
    return this.page.locator('app-eld-state-selector').first().locator('input');
  }

  /**
   * Находит видимый пункт открытого выпадающего списка формы по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getDropdownItem(text: string): Locator {
    return this.page.locator('app-dropdown-item:visible').filter({ hasText: text }).first();
  }

  /**
   * Находит поле "Home terminal time zone" формы аккаунта.
   * @returns Локатор поля.
   */
  get timeZoneInput(): Locator {
    return this.page.locator('form input[placeholder="Select home terminal time zone"]');
  }

  /**
   * Находит чекбокс формы аккаунта по formcontrolname.
   * @param name Имя контрола.
   * @returns Локатор чекбокса.
   */
  getAccountCheckBox(name: string): Locator {
    return this.page.locator(`form app-check-box[formcontrolname="${name}"]`);
  }

  /**
   * Находит поле выбора "Company cycle rule" блока USA INFO.
   * @returns Локатор поля.
   */
  get usaCycleRuleDropdown(): Locator {
    return this.page.locator(
      'app-dropdown[formcontrolname="defaultUsaCycleRule"] app-dropdown-match',
    );
  }

  /**
   * Находит кнопку "Submit" формы аккаунта флит-менеджера.
   * @returns Локатор кнопки.
   */
  get accountSubmitButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.submit });
  }

  /**
   * Preconditions: пользователь кейса с подтверждёнными ролями эмплои "AA-900035 owner" в порталах техника
   * и флит-менеджера и своим активным флит-менеджером авторизован в портале техника со своим аккаунтом;
   * открыта страница "Customers".
   */
  override async prepareCase(): Promise<void> {
    // Окно "EZ LYNK ELD subscription not active" появляется в портале флит-менеджера с задержкой
    // и перекрывает боковое меню: перед действиями оно закрывается кнопкой "Close".
    await this.page.addLocatorHandler(this.subscriptionModalText, async () => {
      // app-button теряет клик раньше 300 мс после отрисовки.
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + data.buttonClickDelayMs,
      );
      await this.click(this.subscriptionCloseButton);
    });
    this.party = data.user;
    this.employeeEmail = await this.selectTechnicianEmail();
    await this.ensureOwnFleetManager();
    const missing = this.findMissingEmployeeRoles(await this.readAccountInfo());
    if (missing.length > 0) {
      await this.registerEmployeeRoles(missing);
      this.party = data.user;
      this.email = this.employeeEmail;
      const code = await this.submitLogin(this.employeeEmail);
      if (code !== data.loginCodes.ok)
        throw new Error(`Подготовка: вход пользователя кейса не удался: ${code}`);
      const left = this.findMissingEmployeeRoles(await this.readAccountInfo());
      if (left.length > 0)
        throw new Error(
          `Подготовка: роли эмплои не подтверждены после приглашений: ${left.join(', ')}`,
        );
    }
    this.email = this.employeeEmail;
    await this.selectOwnAccounts();
    await this.openCustomers();
    await this.closeSwitchAppsHint();
  }

  /**
   * Ищет роли эмплои "AA-900035 owner", которых у пользователя нет в подтверждённом виде
   * (ожидающее приглашение уже даёт аккаунт с ролью, но isConfirmed у него не true).
   * @param info Ответ operation/info пользователя кейса.
   * @returns Алиасы недостающих ролей эмплои.
   */
  findMissingEmployeeRoles(info: AccountInfo): string[] {
    const accounts = (info.realms ?? []).flatMap((realm) => realm.userAccounts ?? []);
    test.info().annotations.push({
      type: 'prep-accounts',
      description: accounts
        .map((a) => `${a.roleRealm?.alias}:${a.masterSignature}:${String(a.isConfirmed)}`)
        .join(', '),
    });
    return [data.roles.technicianEmployee, data.roles.fleetManagerEmployee].filter(
      (alias) =>
        !accounts.some(
          (account) =>
            account.roleRealm?.alias === alias &&
            account.isConfirmed === true &&
            account.masterSignature === data.ownerCompany,
        ),
    );
  }

  /**
   * Работодатель кейса приглашает пользователя эмплои в недостающих порталах, пользователь принимает
   * приглашения по письмам.
   * @param missing Алиасы недостающих ролей эмплои.
   */
  async registerEmployeeRoles(missing: string[]): Promise<void> {
    this.party = data.owner;
    this.email = await this.selectTechnicianEmail();
    const urls: string[] = [];
    if (missing.includes(data.roles.technicianEmployee))
      urls.push(await this.sendTechnicianInvite());
    if (missing.includes(data.roles.fleetManagerEmployee)) {
      await this.ensureOwnFleetManager();
      urls.push(await this.sendFleetInvite());
    }
    for (const url of urls) await this.confirmEmployeeInvite(url);
  }

  /**
   * Работодатель приглашает пользователя эмплои через "INVITE EMPLOYEE" страницы "Manage Employees"
   * портала техника; ожидающее приглашение прошлого прогона удаляется перед новым.
   * @returns Адрес ссылки "Complete registration" из письма-приглашения.
   */
  async sendTechnicianInvite(): Promise<string> {
    await this.openTechnicianPortal();
    const invite = new CaseInvite(this.page, this.employeeEmail);
    this.caseInvites.push(invite);
    await invite.openManageEmployees();
    if (await invite.employeeRow.isVisible()) {
      await invite.deleteInvite();
      await invite.openManageEmployees();
    }
    await invite.openInviteModal();
    await invite.fillInvitee();
    // Старое письмо-приглашение ведёт на прежнее приглашение: ящик очищается до отправки нового.
    await invite.deleteInviteMails();
    await invite.sendInvitation();
    const message = await invite.waitForInviteMail();
    if (!message)
      throw new Error(
        `Подготовка: письмо-приглашение техника не пришло: ${invite.mailPollSummary}`,
      );
    return this.readInviteUrl(message);
  }

  /**
   * Работодатель приглашает пользователя эмплои через "INVITE EMPLOYEE" страницы "Employees"
   * портала флит-менеджера.
   * @returns Адрес ссылки "Complete registration" из письма-приглашения.
   */
  async sendFleetInvite(): Promise<string> {
    await this.openFleetManagerPortal();
    const invite = new CaseInvite(this.page, this.employeeEmail);
    this.caseInvites.push(invite);
    await invite.openFleetEmployees(data.readEnv('WEB_BASE_URL'));
    await invite.openInviteModal();
    await invite.fillInvitee();
    await invite.deleteInviteMails();
    if (!(await invite.sendFleetInvitation()))
      throw new Error('Подготовка: стенд отклонил приглашение эмплои флит-менеджера');
    const message = await invite.waitForInviteMail();
    if (!message)
      throw new Error(
        `Подготовка: письмо-приглашение флит-менеджера не пришло: ${invite.mailPollSummary}`,
      );
    return this.readInviteUrl(message);
  }

  /**
   * Открывает ссылку письма-приглашения без сессии работодателя, на странице "Fill in to complete
   * the registration" (имя и фамилия заполнены) нажимает "Submit" и принимает показанные стендом
   * юридические документы, пока не появится сообщение об успешной регистрации.
   * @param url Адрес ссылки "Complete registration".
   */
  async confirmEmployeeInvite(url: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(url);
    await this.waitFor(this.inviteEmailInput);
    await this.checkValue(this.inviteEmailInput, this.employeeEmail);
    // Для нового логина страница просит пароль; для существующего полей пароля нет.
    if (await this.invitePasswordInput.isVisible()) {
      await this.fill(this.getField('password'), data.readEnv('TEST_PASSWORD'), {
        sensitive: true,
      });
      await this.fill(this.getField('confirmPassword'), data.readEnv('TEST_PASSWORD'), {
        sensitive: true,
      });
    }
    await this.waitForClickDelay();
    await this.click(this.inviteSubmitButton);
    // Приглашение флит-менеджера может показать Terms of Use и Privacy Policy перед сообщением об успехе.
    for (const next of [this.renderedLegalDocumentFrame, this.privacyTitle]) {
      await this.inviteCompletedMessage
        .or(next)
        .first()
        .waitFor({ timeout: data.portalLoadTimeoutMs });
      if (await this.inviteCompletedMessage.isVisible()) return;
      await this.confirmLegalDocument();
    }
    await this.waitFor(this.inviteCompletedMessage);
  }

  /**
   * Активирует свой аккаунт флит-менеджера текущего участника, если его ещё нет: портал флит-менеджера
   * через 9dot и форма "PLEASE FILL IN YOUR ACCOUNT INFO".
   */
  async ensureOwnFleetManager(): Promise<void> {
    if ((await this.readAccountRoles()).includes(data.roles.fleetManager)) return;
    await this.openFleetManagerPortal();
    await this.registerFleetManagerAccount();
  }

  /**
   * Заполняет форму "PLEASE FILL IN YOUR ACCOUNT INFO" текущего участника (обязательные поля, USA INFO
   * без CANADA INFO) и нажимает "Submit"; без этого гостевой флит-менеджер неактивен.
   */
  async registerFleetManagerAccount(): Promise<void> {
    const form = data.accountForm;
    const party = this.party.fleetForm;
    await this.openRoute(data.routes.fleetManagerCreate);
    await this.getAccountInput('firstName').waitFor({ timeout: data.portalLoadTimeoutMs });
    await this.fill(this.getAccountInput('firstName'), party.firstName);
    await this.fill(this.getAccountInput('lastName'), party.lastName);
    await this.fill(this.getAccountInput('name'), party.carrierName);
    await this.fill(this.getAccountInput('address'), form.address);
    await this.fill(this.getAccountInput('city'), form.city);
    await this.click(this.timeZoneInput);
    await this.click(this.getDropdownItem(form.timeZone));
    await this.click(this.accountStateInput);
    await this.fill(this.accountStateInput, form.stateQueryStart);
    await this.press(this.accountStateInput, form.stateQueryLastKey);
    await this.click(this.getDropdownItem(form.state));
    await this.fill(this.getAccountInput('zipCode'), form.zipCode);
    await this.click(this.getAccountCheckBox('useHomeAddressAsPrincipalAddress'));
    await this.fill(this.getAccountInput('usdotNumber'), form.buildUsdotNumber());
    await this.click(this.usaCycleRuleDropdown);
    await this.click(this.getDropdownItem(form.usaCycleRule));
    await this.click(this.getAccountCheckBox('operatingInCanada'));
    await this.waitForClickDelay();
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.confirmFleetManagerRequest),
    );
    await this.click(this.accountSubmitButton);
    const result = await response;
    if (!result.ok())
      throw new Error(
        `Подготовка: ${data.confirmFleetManagerRequest.path}: HTTP ${result.status()} ${await result.text()}`,
      );
    await test.step(`Дождаться выхода из формы аккаунта [путь=${data.routes.fleetManagerCreate}]`, async () => {
      await this.page.waitForURL(
        (url) => !url.pathname.startsWith(data.routes.fleetManagerCreate),
        { timeout: data.portalLoadTimeoutMs },
      );
    });
    await this.checkAccountRole(data.roles.fleetManager);
  }

  /**
   * Дожидается онбординг-страницы, портала техника или флит-менеджера после входа и оставляет открытым
   * портал техника: "Access now" в TECHNICIAN на онбординге, 9dot "Technician" в портале флит-менеджера.
   * Переход в портал на стенде занимает до минуты, поэтому ожидание — 180 с.
   */
  override async openTechnicianPortal(): Promise<void> {
    await this.storeLinks
      .first()
      .or(this.customersLink)
      .or(this.logsLink)
      .first()
      .waitFor({ timeout: data.portalLoadTimeoutMs });
    if (await this.storeLinks.first().isVisible()) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.click(this.technicianAccessNowButton);
    } else if (!(await this.customersLink.isVisible())) {
      await this.selectPortal(data.texts.technician, this.customersLink);
    }
    await this.waitForPortal(this.customersLink);
  }

  /** Открывает портал флит-менеджера через портал техника и меню 9dot, если он ещё не открыт. */
  async openFleetManagerPortal(): Promise<void> {
    await this.storeLinks
      .first()
      .or(this.customersLink)
      .or(this.logsLink)
      .first()
      .waitFor({ timeout: data.portalLoadTimeoutMs });
    if (await this.logsLink.isVisible()) return;
    await this.openTechnicianPortal();
    await this.selectPortal(data.texts.fleetManager, this.logsLink);
  }

  /**
   * Выбирает портал в меню 9dot и дожидается его загрузки.
   * @param name Название пункта меню 9dot.
   * @param ready Элемент, появляющийся после загрузки портала.
   */
  async selectPortal(name: RegExp, ready: Locator): Promise<void> {
    await this.openSwitchPortalMenu();
    await this.click(this.getPortalItem(name));
    await this.waitForPortal(ready);
  }

  /**
   * Дожидается элемента загруженного портала и окончания глобальной загрузки.
   * @param ready Элемент, появляющийся после загрузки портала.
   */
  async waitForPortal(ready: Locator): Promise<void> {
    await test.step(`Дождаться загрузки портала [элемент=${ready}]`, async () => {
      await ready.waitFor({ timeout: data.portalLoadTimeoutMs });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
  }

  /**
   * Дожидается страницы портала по адресу и окончания глобальной загрузки.
   * @param url Шаблон адреса страницы.
   */
  async waitForPortalUrl(url: RegExp): Promise<void> {
    await test.step(`Дождаться страницы портала [адрес=${url}]`, async () => {
      await this.page.waitForURL(url, { timeout: data.portalLoadTimeoutMs });
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
  }

  /** Закрывает меню 9dot повторным нажатием на кнопку 9dot, если меню открыто. */
  async closeSwitchPortalMenu(): Promise<void> {
    if (!(await this.switchPortalMenu.isVisible())) return;
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.switchPortalMenu, 'hidden');
  }

  /**
   * Находит раскрытое левое боковое меню.
   * @returns Локатор раскрытого меню.
   */
  get openedSidebar(): Locator {
    return this.page.locator('.sidebar.sidebar--open:visible').first();
  }

  /**
   * Находит профиль компании страницы "Fleet Manager App Information" (блок OVERVIEW и данные перевозчика).
   * @returns Локатор профиля.
   */
  get companyProfile(): Locator {
    return this.page.locator('app-eld-company-profile');
  }

  /**
   * Находит список логов страницы "Logs" портала флит-менеджера.
   * @returns Локатор списка.
   */
  get logList(): Locator {
    return this.page.locator('app-eld-log-list');
  }

  /** Открывает левое боковое меню кнопкой-гамбургером, если оно ещё не раскрыто. */
  async openSidebar(): Promise<void> {
    await this.closeSwitchAppsHint();
    if (await this.openedSidebar.isVisible()) return;
    await this.click(this.sidebarToggle);
    await this.waitFor(this.openedSidebar);
  }

  /**
   * Перед шагами выбирает свой аккаунт в портале флит-менеджера и в портале техника: стенд помнит
   * последнюю выбранную роль в каждом портале, а прошлый прогон заканчивается в роли эмплои флит-менеджера.
   */
  async selectOwnAccounts(): Promise<void> {
    await this.openTechnicianPortal();
    await this.selectPortal(data.texts.fleetManager, this.logsLink);
    await this.selectOwnAccount(data.roles.fleetManager);
    await this.selectPortal(data.texts.technician, this.customersLink);
    await this.selectOwnAccount(data.roles.technician);
  }

  /**
   * Переходит в аккаунт своей компании через контрол своей компании бокового меню, если текущий аккаунт
   * портала другой, и дожидается смены аккаунта.
   * @param alias Алиас роли своего аккаунта в текущем портале.
   */
  async selectOwnAccount(alias: string): Promise<void> {
    if ((await this.readCurrentAccount()).alias === alias) return;
    await this.openSidebar();
    await this.click(this.ownCompanyItem);
    await test.step(`Дождаться аккаунта своей компании [роль=${alias}]`, async () => {
      await expect
        .poll(async () => (await this.readCurrentAccount()).alias, {
          message: 'Роль текущего аккаунта после выбора своей компании',
          timeout: data.portalLoadTimeoutMs,
        })
        .toBe(alias);
      await this.globalLoading.waitFor({ state: 'detached', timeout: data.portalLoadTimeoutMs });
    });
  }

  /**
   * Читает аккаунты пользователя через UI: дожидается окончания глобальной загрузки, заново открывает текущую
   * страницу портала (вне /wp/ — портал) и берёт ответ GET operation/info, который отправило приложение.
   * @returns Ответ operation/info.
   */
  async readAccountInfo(): Promise<AccountInfo> {
    return test.step(`Прочитать аккаунты пользователя [ответ=${data.infoRequest.path}]`, async () => {
      const baseUrl = data.readEnv('WEB_BASE_URL');
      let lastError: unknown;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await this.globalLoading.waitFor({
            state: 'detached',
            timeout: data.portalLoadTimeoutMs,
          });
          const current = new URL(this.page.url(), baseUrl);
          const target = current.pathname.startsWith('/wp/')
            ? current.href
            : new URL('/wp/', baseUrl).href;
          // Ждать ответ только после ухода со старой страницы: тело её запроса теряется при переходе.
          await this.page.goto(target, { waitUntil: 'commit', timeout: data.portalLoadTimeoutMs });
          const response = await this.page.waitForResponse(
            (r: Response) => this.isRequest(r, data.infoRequest),
            { timeout: data.portalLoadTimeoutMs },
          );
          if (!response.ok())
            throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status()}`);
          const info = (await response.json()) as AccountInfo;
          await this.page.waitForLoadState('load', { timeout: data.portalLoadTimeoutMs });
          return info;
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(`Аккаунты пользователя не прочитаны: ${String(lastError)}`);
    });
  }

  /**
   * Читает текущий аккаунт пользователя: алиас роли user.roleRealm и название компании company.
   * @returns Алиас роли и название компании текущего аккаунта.
   */
  async readCurrentAccount(): Promise<CurrentAccount> {
    const info = await this.readAccountInfo();
    return { alias: info.user?.roleRealm?.alias ?? '', company: info.company?.name ?? '' };
  }

  /**
   * Проверяет текущий аккаунт пользователя (роль и компанию) с настроенными повторами.
   * @param alias Ожидаемый алиас роли текущего аккаунта.
   * @param company Ожидаемое название компании текущего аккаунта.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  checkCurrentAccount(alias: string, company: string, expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить текущий аккаунт пользователя [роль=${alias}, компания=${company}]`,
      async () => {
        const current = await this.readCurrentAccount();
        expect(current, 'Текущий аккаунт пользователя (operation/info)').toEqual({
          alias,
          company,
        });
      },
      expectedResult,
    );
  }

  /**
   * Проверяет выделение пункта меню 9dot: класс portal-active и синий цвет названия.
   * @param item Пункт меню 9dot.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  checkPortalHighlighted(item: Locator, expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить выделение пункта меню 9dot [локатор=${item}, цвет=${data.activePortalColor}]`,
      async () => {
        await expect(item).toHaveClass(data.activePortalClass);
        await expect(item.locator('.portal-name')).toHaveCSS('color', data.activePortalColor);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет роль текущего аккаунта пользователя (operation/info user.roleRealm) с повторами.
   * @param alias Ожидаемый алиас роли.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  checkCurrentRole(alias: string, expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить роль текущего аккаунта пользователя [роль=${alias}]`,
      async () => {
        await expect
          .poll(async () => (await this.readCurrentAccount()).alias, {
            message: 'Роль текущего аккаунта (operation/info)',
            timeout: data.portalLoadTimeoutMs,
          })
          .toBe(alias);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что заголовок портала не принадлежит аккаунту эмплои (нет "(employee)").
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  checkNotEmployeeTitle(expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить заголовок портала без "(employee)" [локатор=${this.portalTitle}]`,
      async () => {
        await expect(this.portalTitle).not.toHaveText(data.employeePortalTitle);
      },
      expectedResult,
    );
  }

  /**
   * Cleanup: через 9dot возвращает пользователя в портал техника, выбирает свой аккаунт техника,
   * выходит из аккаунта и удаляет письма кейса. Сбой возврата не скрывает ошибку теста.
   */
  override async cleanUpCase(): Promise<void> {
    try {
      await this.closeSwitchPortalMenu();
      if (!(await this.customersLink.isVisible()) && (await this.switchPortalToggle.isVisible()))
        await this.selectPortal(data.texts.technician, this.customersLink);
      if (await this.customersLink.isVisible()) await this.selectOwnAccount(data.roles.technician);
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Возврат в свой аккаунт техника не выполнен: ${String(error)}`,
      });
    }
    await this.cleanUpSession();
  }

  /** Закрывает меню 9dot, выходит из аккаунта и удаляет письма подтверждения и приглашений кейса. */
  async cleanUpSession(): Promise<void> {
    await super.cleanUpCase();
    for (const invite of this.caseInvites) await invite.deleteInviteMails();
  }

  /**
   * Сценарий AA-900035-001: из "Customers" портала техника меню 9dot открывает свой аккаунт флит-менеджера
   * и выделяет текущий портал; контрол своей компании открывает "Fleet Manager App Information";
   * "Roles Shared with Me" → "Employee at AA-900035 owner" открывает "Logs" компании-работодателя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPortalSwitch({
    portalSwitchPage: portal,
    expectedResult,
  }: PortalSwitchFixtures): Promise<void> {
    const technician = portal.getPortalItem(data.texts.technician);
    const fleetManager = portal.getPortalItem(data.texts.fleetManager);
    // Шаг 1: нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkVisibility([technician, fleetManager], data.expected.portalOptions);
    await portal.checkPortalHighlighted(technician, data.expected.currentPortalHighlighted);
    await portal.checkAttribute(
      fleetManager,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.currentPortalHighlighted,
    );
    // Шаг 2: выбрать "Fleet Manager".
    await portal.click(fleetManager);
    await portal.waitForPortal(portal.logsLink);
    await portal.checkUrl(portal.page, data.fleetPortalUrl, {}, data.expected.fleetPortalOpened);
    await portal.checkVisibility(portal.logsLink, data.expected.fleetPortalOpened);
    await portal.checkText(
      portal.portalTitle,
      data.ownFleetPortalTitle,
      data.expected.ownFleetAccount,
    );
    await portal.checkCurrentAccount(
      data.roles.fleetManager,
      data.ownCompany,
      data.expected.ownFleetAccount,
    );
    // Шаг 3: повторно нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkPortalHighlighted(fleetManager, data.expected.fleetManagerHighlighted);
    await portal.checkAttribute(
      technician,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.fleetManagerHighlighted,
    );
    // Шаг 4: открыть левое боковое меню (меню 9dot закрывается повторным нажатием).
    await portal.closeSwitchPortalMenu();
    await portal.openSidebar();
    // Шаг 5: нажать аватарку (плейсхолдер) и название своей компании.
    await portal.click(portal.ownCompanyItem);
    await portal.waitForPortalUrl(data.companyUrl);
    await portal.checkUrl(portal.page, data.companyUrl, {}, data.expected.ownCompanyOpened);
    await portal.checkClass(
      portal.fleetManagerAppInformationLink,
      data.activeLinkClass,
      data.expected.ownCompanyOpened,
    );
    await portal.checkTextContains(
      portal.companyProfile,
      data.ownCompany,
      data.expected.ownCompanyOpened,
    );
    await portal.checkCurrentAccount(
      data.roles.fleetManager,
      data.ownCompany,
      data.expected.ownCompanyOpened,
    );
    // Шаг 6: открыть "Roles Shared with Me".
    await portal.openSidebar();
    await portal.click(portal.rolesSharedWithMeToggle);
    // Шаг 7: выбрать "Employee at AA-900035 owner".
    await portal.click(portal.employeeAtOwnerItem);
    await portal.waitForPortalUrl(data.logsUrl);
    await portal.checkCurrentAccount(
      data.roles.fleetManagerEmployee,
      data.ownerCompany,
      data.expected.employeeAccount,
    );
    await portal.checkText(
      portal.portalTitle,
      data.employeeFleetPortalTitle,
      data.expected.employeeAccount,
    );
    await portal.checkUrl(portal.page, data.logsUrl, {}, data.expected.ownerLogs);
    await portal.checkVisibility(portal.logList, data.expected.ownerLogs);
    await portal.checkClass(portal.logsLink, data.activeLinkClass, expectedResult);
  }
}
