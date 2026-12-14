import { test, type Locator, type Page, type Response } from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import {
  FLEET_TO_TECHNICIAN_SWITCH as data,
  type PortalSwitchParty,
} from '../testdata/fleetToTechnicianSwitch.js';
import { expect } from '../ui/failureEvidence.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.js';

type FleetToTechnicianSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetToTechnicianSwitchFixtures.js').test>[2]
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

/** Страница "Manage Employees" техника-работодателя: приглашение пользователя кейса эмплои и письмо. */
class CaseInvite extends EmployeeInvitePage {
  /**
   * Связывает страницу "Manage Employees" с браузерной страницей работодателя и адресом пользователя кейса.
   * @param page Браузерная страница работодателя.
   * @param employeeEmail Адрес пользователя кейса.
   */
  constructor(
    page: Page,
    override readonly employeeEmail: string,
  ) {
    super(page);
  }

  /** Вводит "First name", "Last name" и "Email" пользователя кейса в окне "INVITE EMPLOYEE". */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }
}

/**
 * Порталы флит-менеджера и техника кейса AA-900035-003 глазами пользователя "AA-900035 tech".
 * Preconditions через web и IMAP готовят пользователя (свой техник и активный флит-менеджер) и работодателя
 * "AA-900035 owner" (техник), который приглашает пользователя эмплои; приглашение принимается по письму.
 * Перед шагами в обоих порталах выбирается свой аккаунт (стенд помнит последнюю роль) и открывается "Logs"
 * своего флит-менеджера. Сценарий переключает портал меню 9dot и роль боковым меню; Cleanup через 9dot
 * возвращает портал флит-менеджера и свою компанию, затем свой аккаунт техника, и выходит.
 */
export class FleetToTechnicianSwitchPage extends CustomersEmptyListPage {
  /** Участник кейса, адреса и формы которого использует подготовка: пользователь или работодатель. */
  party: PortalSwitchParty = data.user;

  /** Email пользователя кейса, под которым выполняется сценарий. */
  employeeEmail = '';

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
   * Находит видимую ссылку Customers боковой панели: первой в DOM может идти скрытая ссылка старой панели.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Находит видимую ссылку "Logs" боковой панели портала флит-менеджера.
   * @returns Локатор ссылки.
   */
  get logsLink(): Locator {
    return this.page.locator('a[href="/eld/wp/logs"]:visible').first();
  }

  /**
   * Находит заголовок портала в шапке (" technician | <Name displayed> ").
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит шапку меню пользователя портала.
   * @returns Локатор шапки меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" открытого меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu a, app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений: она перекрывает кнопки справа вверху.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит кнопку меню 9dot в шапке портала.
   * @returns Локатор кнопки.
   */
  get switchPortalToggle(): Locator {
    return this.page.locator('app-switch-portal .switch-portal-toggle');
  }

  /**
   * Находит открытое меню 9dot.
   * @returns Локатор меню.
   */
  get switchPortalMenu(): Locator {
    return this.page.locator('.switch-portal-container');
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
   * Находит кнопку открытия левого бокового меню (гамбургер).
   * @returns Локатор кнопки.
   */
  get sidebarToggle(): Locator {
    return this.page.locator('.sidebar-header .sidebar-item-left').first();
  }

  /**
   * Находит раскрытое левое боковое меню.
   * @returns Локатор раскрытого меню.
   */
  get openedSidebar(): Locator {
    return this.page.locator('.sidebar.sidebar--open:visible').first();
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
   * Находит ссылку "Technician App Information" подменю "Settings" (может быть скрыта в свёрнутом подменю).
   * @returns Локатор ссылки.
   */
  get technicianAppInformationLink(): Locator {
    return this.page
      .locator('a[ng-click*="navigateToTechnicianAppPage"]')
      .filter({ hasText: data.texts.technicianAppInformation });
  }

  /**
   * Находит блок данных компании страницы "Technician App Information".
   * @returns Локатор блока.
   */
  get appInformation(): Locator {
    return this.page.locator('app-information').first();
  }

  /**
   * Находит поле Email страницы завершения регистрации эмплои.
   * @returns Локатор поля.
   */
  get inviteEmailInput(): Locator {
    return this.page.locator('input[formcontrolname="email"]');
  }

  /**
   * Находит поле пароля страницы завершения регистрации эмплои (только для нового логина).
   * @returns Локатор поля.
   */
  get invitePasswordInput(): Locator {
    return this.page.locator('input[type="password"]').first();
  }

  /**
   * Находит кнопку подтверждения страницы приглашения ("Submit" для существующего логина, "Proceed" для нового).
   * @returns Локатор кнопки.
   */
  get inviteSubmitButton(): Locator {
    return this.page.locator('app-button:visible').filter({ hasText: data.texts.inviteSubmit });
  }

  /**
   * Находит сообщение об успешной регистрации эмплои ("You've successfully completed the registration").
   * @returns Локатор сообщения.
   */
  get inviteCompletedMessage(): Locator {
    return this.page.getByText(data.inviteMail.completed).first();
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
   * Preconditions: пользователь кейса со своим техником, активным флит-менеджером и подтверждённой ролью
   * эмплои техника "AA-900035 owner" авторизован в портале флит-менеджера со своим аккаунтом на странице "Logs".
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
    if (!this.hasEmployeeRole(await this.readAccountInfo())) {
      await this.registerEmployeeRole();
      this.party = data.user;
      this.email = this.employeeEmail;
      const code = await this.submitLogin(this.employeeEmail);
      if (code !== data.loginCodes.ok)
        throw new Error(`Подготовка: вход пользователя кейса не удался: ${code}`);
      if (!this.hasEmployeeRole(await this.readAccountInfo()))
        throw new Error('Подготовка: роль эмплои техника не подтверждена после приглашения');
    }
    this.email = this.employeeEmail;
    await this.openTechnicianPortal();
    await this.selectOwnAccount(data.roles.technician);
    await this.selectPortal(data.texts.fleetManager, this.logsLink);
    await this.selectOwnAccount(data.roles.fleetManager);
    await this.click(this.logsLink);
    await this.waitForPortalUrl(data.logsUrl);
    await this.closeSwitchAppsHint();
    const current = await this.readCurrentAccount();
    if (current.alias !== data.roles.fleetManager || current.company !== data.ownCompany)
      throw new Error(
        `Подготовка: перед шагами ожидался свой флит-менеджер, текущий аккаунт ${current.alias} / ${current.company}`,
      );
  }

  /**
   * Проверяет, есть ли у пользователя подтверждённая роль эмплои техника "AA-900035 owner"
   * (ожидающее приглашение уже даёт аккаунт с ролью, но isConfirmed у него не true).
   * @param info Ответ operation/info пользователя кейса.
   * @returns true, если роль есть и подтверждена.
   */
  hasEmployeeRole(info: AccountInfo): boolean {
    const accounts = (info.realms ?? []).flatMap((realm) => realm.userAccounts ?? []);
    test.info().annotations.push({
      type: 'prep-accounts',
      description: accounts
        .map((a) => `${a.roleRealm?.alias}:${a.masterSignature}:${String(a.isConfirmed)}`)
        .join(', '),
    });
    return accounts.some(
      (account) =>
        account.roleRealm?.alias === data.roles.technicianEmployee &&
        account.isConfirmed === true &&
        account.masterSignature === data.ownerCompany,
    );
  }

  /**
   * Работодатель кейса приглашает пользователя эмплои через "INVITE EMPLOYEE" страницы "Manage Employees"
   * портала техника (ожидающее приглашение прошлого прогона удаляется), пользователь принимает его по письму.
   */
  async registerEmployeeRole(): Promise<void> {
    this.party = data.owner;
    this.email = await this.selectTechnicianEmail();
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
      throw new Error(`Подготовка: письмо-приглашение не пришло: ${invite.mailPollSummary}`);
    await this.confirmEmployeeInvite(this.readInviteUrl(message));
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
   * Открывает ссылку письма-приглашения без сессии работодателя, на странице "Fill in to complete
   * the registration" нажимает "Submit" (для нового логина задаёт пароль и нажимает "Proceed") и принимает
   * показанные стендом юридические документы, пока не появится сообщение об успешной регистрации.
   * @param url Адрес ссылки "Complete registration".
   */
  async confirmEmployeeInvite(url: string): Promise<void> {
    await this.page.context().clearCookies();
    await this.openRoute(url);
    await this.waitFor(this.inviteEmailInput);
    await this.checkValue(this.inviteEmailInput, this.employeeEmail);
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
   * Активирует свой аккаунт флит-менеджера пользователя, если его ещё нет: портал флит-менеджера
   * через 9dot и форма "PLEASE FILL IN YOUR ACCOUNT INFO".
   */
  async ensureOwnFleetManager(): Promise<void> {
    if ((await this.readAccountRoles()).includes(data.roles.fleetManager)) return;
    await this.openTechnicianPortal();
    await this.selectPortal(
      data.texts.fleetManager,
      this.logsLink.or(this.getAccountInput('firstName')),
    );
    await this.registerFleetManagerAccount();
  }

  /**
   * Заполняет форму "PLEASE FILL IN YOUR ACCOUNT INFO" пользователя (обязательные поля, USA INFO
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

  /** Закрывает подсказку "You can switch between applications here." кнопкой "Got it!", если она показана. */
  async closeSwitchAppsHint(): Promise<void> {
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /** Закрывает подсказку переключения приложений, если она есть, и открывает меню 9dot. */
  async openSwitchPortalMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.switchPortalMenu);
  }

  /** Закрывает меню 9dot повторным нажатием на кнопку 9dot, если меню открыто. */
  async closeSwitchPortalMenu(): Promise<void> {
    if (!(await this.switchPortalMenu.isVisible())) return;
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.switchPortalMenu, 'hidden');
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
      await ready.first().waitFor({ timeout: data.portalLoadTimeoutMs });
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

  /** Открывает левое боковое меню кнопкой-гамбургером, если оно ещё не раскрыто. */
  async openSidebar(): Promise<void> {
    await this.closeSwitchAppsHint();
    if (await this.openedSidebar.isVisible()) return;
    await this.click(this.sidebarToggle);
    await this.waitFor(this.openedSidebar);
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
   * Читает аккаунты пользователя из GET /api/web-application/operation/info.
   * @returns Ответ operation/info.
   */
  async readAccountInfo(): Promise<AccountInfo> {
    return test.step(`Прочитать аккаунты пользователя [запрос=${data.infoRequest.path}]`, async () => {
      const response = await this.readAppLoadResponse(
        this.page,
        data.infoRequest.path,
        data.readEnv('WEB_BASE_URL'),
      );
      if (!response.isOk) throw new Error(`GET ${data.infoRequest.path}: HTTP ${response.status}`);
      return response.body as AccountInfo;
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

  /** Выходит из аккаунта через меню пользователя портала и дожидается страницы входа. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.portalLoadTimeoutMs,
      });
    });
  }

  /**
   * Cleanup: через 9dot возвращает пользователя в портал флит-менеджера и нажимает свою компанию в боковом
   * меню, затем выбирает свой аккаунт техника (стенд помнит последнюю роль портала), выходит из аккаунта и
   * удаляет письма кейса. Сбой возврата не скрывает ошибку теста.
   */
  async cleanUpCase(): Promise<void> {
    try {
      await this.closeSwitchPortalMenu();
      if (!(await this.logsLink.isVisible()) && (await this.switchPortalToggle.isVisible()))
        await this.selectPortal(data.texts.fleetManager, this.logsLink);
      if (await this.logsLink.isVisible()) {
        await this.openSidebar();
        await this.click(this.ownCompanyItem);
        await this.waitForPortalUrl(data.fleetCompanyUrl);
        await this.selectOwnAccount(data.roles.fleetManager);
        await this.selectPortal(data.texts.technician, this.customersLink);
        await this.selectOwnAccount(data.roles.technician);
      }
      if (await this.userMenuHeader.isVisible()) await this.logOutThroughUserMenu();
    } catch (error) {
      test.info().annotations.push({
        type: 'cleanup-warning',
        description: `Возврат в свои аккаунты или выход не выполнен: ${String(error)}`,
      });
    }
    await this.cleanCase();
    for (const invite of this.caseInvites) await invite.deleteInviteMails();
  }

  /**
   * Сценарий AA-900035-003: из "Logs" портала флит-менеджера меню 9dot открывает свой аккаунт техника
   * и выделяет текущий портал; контрол своей компании открывает "Technician App Information";
   * "Roles Shared with Me" → "Employee at AA-900035 owner" открывает "Customers" компании-работодателя.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetToTechnicianSwitch({
    fleetToTechnicianSwitchPage: portal,
    expectedResult,
  }: FleetToTechnicianSwitchFixtures): Promise<void> {
    const technician = portal.getPortalItem(data.texts.technician);
    const fleetManager = portal.getPortalItem(data.texts.fleetManager);
    // Шаг 1: нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkVisibility([technician, fleetManager], data.expected.portalOptions);
    await portal.checkPortalHighlighted(fleetManager, data.expected.currentPortalHighlighted);
    await portal.checkAttribute(
      technician,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.currentPortalHighlighted,
    );
    // Шаг 2: выбрать "Technician".
    await portal.click(technician);
    await portal.waitForPortal(portal.customersLink);
    await portal.checkUrl(
      portal.page,
      data.technicianPortalUrl,
      {},
      data.expected.technicianPortalOpened,
    );
    await portal.checkVisibility(portal.customersLink, data.expected.technicianPortalOpened);
    await portal.checkText(
      portal.portalTitle,
      data.ownTechnicianPortalTitle,
      data.expected.ownTechnicianAccount,
    );
    await portal.checkCurrentAccount(
      data.roles.technician,
      data.ownCompany,
      data.expected.ownTechnicianAccount,
    );
    // Шаг 3: повторно нажать 9dot.
    await portal.openSwitchPortalMenu();
    await portal.checkPortalHighlighted(technician, data.expected.technicianHighlighted);
    await portal.checkAttribute(
      fleetManager,
      'class',
      data.activePortalClass,
      { not: true },
      data.expected.technicianHighlighted,
    );
    // Шаг 4: открыть левое боковое меню (меню 9dot закрывается повторным нажатием).
    await portal.closeSwitchPortalMenu();
    await portal.openSidebar();
    // Шаг 5: нажать аватарку (плейсхолдер) и название своей компании.
    await portal.click(portal.ownCompanyItem);
    await portal.waitForPortalUrl(data.technicianAppInformationUrl);
    await portal.checkUrl(
      portal.page,
      data.technicianAppInformationUrl,
      {},
      data.expected.ownCompanyOpened,
    );
    await portal.checkClass(
      portal.technicianAppInformationLink,
      data.activeLinkClass,
      data.expected.ownCompanyOpened,
    );
    await portal.checkTextContains(
      portal.appInformation,
      data.ownCompany,
      data.expected.ownCompanyOpened,
    );
    await portal.checkCurrentAccount(
      data.roles.technician,
      data.ownCompany,
      data.expected.ownCompanyOpened,
    );
    // Шаг 6: открыть "Roles Shared with Me".
    await portal.openSidebar();
    // Пункты подменю — flyout: Playwright считает их видимыми и до раскрытия, поэтому раскрывается всегда.
    await portal.click(portal.rolesSharedWithMeToggle);
    // Шаг 7: выбрать "Employee at AA-900035 owner".
    await portal.click(portal.employeeAtOwnerItem);
    await portal.waitForPortalUrl(data.customersUrl);
    await portal.checkCurrentAccount(
      data.roles.technicianEmployee,
      data.ownerCompany,
      data.expected.employeeAccount,
    );
    await portal.checkText(
      portal.portalTitle,
      data.employeeTechnicianPortalTitle,
      data.expected.employeeAccount,
    );
    await portal.checkUrl(portal.page, data.customersUrl, {}, data.expected.ownerCustomers);
    await portal.checkVisibility(portal.customersList, data.expected.ownerCustomers);
    await portal.checkTextContains(
      portal.portalTitle,
      data.ownerCompany,
      data.expected.ownerCustomers,
    );
    await portal.checkClass(portal.customersLink, data.activeLinkClass, expectedResult);
  }
}
