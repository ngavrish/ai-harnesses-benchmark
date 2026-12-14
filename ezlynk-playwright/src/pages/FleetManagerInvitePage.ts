import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import type { MailMessage } from '../api/ImapInbox.js';
import { EMPLOYEE_INVITE as base } from '../testdata/employeeInvite.js';
import { FLEET_MANAGER_INVITE as data } from '../testdata/fleetManagerInvite.js';
import { EmployeeInvitePage } from './EmployeeInvitePage.wip.js';
import { LoginBlockAccountPage } from './LoginBlockAccountPage.js';

type FleetManagerInviteFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetManagerInviteFixtures.js').test>[2]
>[0];

/**
 * Флит-менеджер кейса в отдельном профиле браузера: регистрация логина с подтверждением по письму,
 * гостевой флит-менеджер ("Access now" в FLEET MANAGER) и полноценный аккаунт формой
 * "PLEASE FILL IN YOUR ACCOUNT INFO".
 */
class CaseFleetManager extends LoginBlockAccountPage {
  /**
   * Связывает страницу отдельного профиля с API входа и почтовым ящиком.
   * @param page Страница отдельного профиля браузера.
   * @param request HTTP-контекст профиля для API входа.
   */
  constructor(page: Page, request: APIRequestContext) {
    super(page, request);
  }

  /**
   * Метка адреса флит-менеджера кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Находит видимую кнопку "Access now" в блоке FLEET MANAGER онбординг-страницы.
   * @returns Локатор кнопки.
   */
  get fleetManagerAccessNowButton(): Locator {
    return this.page
      .locator('.mode-fleetmanager app-button-icon:visible')
      .filter({ hasText: data.texts.accessNow })
      .first();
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
   * Preconditions: логин флит-менеджера кейса зарегистрирован и подтверждён, у него есть полноценный
   * аккаунт флит-менеджера; сессия профиля в конце сбрасывается.
   * @returns Email флит-менеджера кейса.
   */
  async prepareFleetManager(): Promise<string> {
    await this.handleSubscriptionModal();
    const email = await this.selectCaseEmail();
    await this.submitLogin(email);
    if (!(await this.readAccountRoles()).some((role) => data.roles.fleetManager.test(role))) {
      await this.openFleetManagerPortal();
      await this.registerFleetManagerAccount();
    }
    await this.page.context().clearCookies();
    return email;
  }

  /**
   * Закрывает окно "EZ LYNK ELD subscription not active" кнопкой "Close", если оно перекрывает страницу.
   */
  async handleSubscriptionModal(): Promise<void> {
    await this.page.addLocatorHandler(this.subscriptionModalText, async () => {
      await this.waitForButtonDelay();
      await this.click(this.subscriptionCloseButton);
    });
  }

  /** Дожидается задержки app-button (в браузерном времени): более ранний клик теряется. */
  async waitForButtonDelay(): Promise<void> {
    const since = await this.page.evaluate(() => performance.now());
    await this.page.waitForFunction(
      (until) => performance.now() >= until,
      since + data.buttonClickDelayMs,
    );
  }

  /**
   * Открывает портал флит-менеджера: на онбординг-странице — кнопкой "Access now" в блоке FLEET MANAGER;
   * без аккаунта флит-менеджера стенд создаёт гостевой.
   */
  async openFleetManagerPortal(): Promise<void> {
    await test.step(`Открыть портал флит-менеджера [путь=${data.routes.fleetPortal}]`, async () => {
      await this.storeLinks
        .first()
        .or(this.customersLink)
        .or(this.logsLink)
        .first()
        .waitFor({ timeout: data.portalLoadTimeoutMs });
    });
    if (await this.storeLinks.first().isVisible()) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitForButtonDelay();
      await this.click(this.fleetManagerAccessNowButton);
    } else if (!(await this.logsLink.isVisible())) {
      await this.click(this.switchPortalToggle);
      await this.click(this.fleetManagerPortal);
    }
    await test.step(`Дождаться портала флит-менеджера [путь=${data.routes.fleetPortal}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.fleetPortal), {
        timeout: data.portalLoadTimeoutMs,
      });
    });
    await this.waitForFleetManagerRole(data.roles.anyFleetManager);
  }

  /**
   * Заполняет форму "PLEASE FILL IN YOUR ACCOUNT INFO" (обязательные поля, USA INFO без CANADA INFO)
   * и нажимает "Submit": гостевой флит-менеджер становится полноценным.
   */
  async registerFleetManagerAccount(): Promise<void> {
    const form = data.fleetForm;
    await test.step(`Открыть форму аккаунта флит-менеджера [путь=${data.routes.fleetManagerCreate}]`, async () => {
      await this.page.goto(new URL(data.routes.fleetManagerCreate, this.page.url()).href, {
        timeout: data.portalLoadTimeoutMs,
      });
      await this.getAccountInput('firstName').waitFor({ timeout: data.portalLoadTimeoutMs });
    });
    await this.fill(this.getAccountInput('firstName'), form.firstName);
    await this.fill(this.getAccountInput('lastName'), form.lastName);
    await this.fill(this.getAccountInput('name'), form.buildCarrierName());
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
    await this.waitForButtonDelay();
    const response = this.waitForResponse(
      this.page,
      (r: Response) =>
        new URL(r.url()).pathname.toLowerCase() === data.confirmFleetManagerRequest.path &&
        r.request().method() === data.confirmFleetManagerRequest.method,
    );
    await this.click(this.accountSubmitButton);
    const result = await response;
    if (!result.ok())
      throw new Error(
        `Подготовка: ${data.confirmFleetManagerRequest.path}: HTTP ${result.status()} ${await result.text()}`,
      );
    await this.waitForFleetManagerRole(data.roles.fleetManager);
  }

  /**
   * Ждёт появления у пользователя аккаунта флит-менеджера с ролью.
   * @param role Шаблон алиаса роли.
   */
  async waitForFleetManagerRole(role: RegExp): Promise<void> {
    await test.step(`Дождаться аккаунта флит-менеджера [роль=${role}]`, async () => {
      await expect
        .poll(async () => (await this.readAccountRoles()).some((alias) => role.test(alias)), {
          timeout: data.portalLoadTimeoutMs,
        })
        .toBe(true);
    });
  }
}

/**
 * "Manage Employees" техника A для кейса AA-900810-001: приглашаемый — зарегистрированный флит-менеджер.
 * Вход, окно "INVITE EMPLOYEE", удаление приглашения и ожидание письма наследуются от EmployeeInvitePage.
 */
export class FleetManagerInvitePage extends EmployeeInvitePage {
  /** Email флит-менеджера кейса; уточняется подготовкой флит-менеджера. */
  override employeeEmail: string = data.buildFleetManagerEmail();

  /** Флит-менеджер кейса: его письма подтверждения логина удаляются в Cleanup. */
  fleetManager: CaseFleetManager | undefined;

  /**
   * Находит подсказку об ошибке у полей окна "INVITE EMPLOYEE".
   * @returns Локатор подсказки.
   */
  get inviteFieldError(): Locator {
    return this.inviteModal.locator('.with-error').first();
  }

  /**
   * Preconditions (часть 1): в отдельном профиле браузера готовит зарегистрированного флит-менеджера кейса.
   * @param browser Браузер для отдельного профиля.
   */
  async prepareFleetManager(browser: Browser): Promise<void> {
    const context = await browser.newContext();
    try {
      this.fleetManager = new CaseFleetManager(await context.newPage(), context.request);
      this.employeeEmail = await this.fleetManager.prepareFleetManager();
    } finally {
      await context.close();
    }
  }

  /**
   * Ищет письма-приглашения флит-менеджеру (тема "You were invited to join ..."): письма подтверждения
   * логина тому же адресату не учитываются.
   * @returns Найденные письма-приглашения.
   */
  override async findInviteMails(): Promise<MailMessage[]> {
    return (await super.findInviteMails()).filter((mail) =>
      data.inviteMail.subject.test(mail.subject),
    );
  }

  /** Шаг 2: вводит "First name" "AA-900810", "Last name" "fleet" и Email флит-менеджера. */
  override async fillInvitee(): Promise<void> {
    await this.fill(this.firstNameInput, data.invitee.firstName);
    await this.fill(this.lastNameInput, data.invitee.lastName);
    await this.fill(this.emailInput, this.employeeEmail, { sensitive: true });
    await this.checkValue(this.emailInput, this.employeeEmail);
  }

  /**
   * Шаг 3: нажимает "Send invitation" и дожидается ответа на приглашение; результат проверяет пункт 3.1.
   * При отказе стенда код ответа и подсказка у поля записываются в аннотацию.
   */
  override async sendInvitation(): Promise<void> {
    await this.waitForRenderedClickDelay(this.sendInvitationButton);
    const response = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, base.inviteRequest),
    );
    await this.click(this.sendInvitationButton);
    const invite = await response;
    if (invite.ok()) {
      await this.waitFor(this.firstNameInput, 'hidden');
      return;
    }
    await this.waitFor(this.inviteFieldError);
    const hint = (await this.inviteFieldError.innerText()).replace(/\s+/g, ' ').trim();
    test.info().annotations.push({
      type: 'invite-rejected',
      description: `${base.inviteRequest.method} ${base.inviteRequest.path}: HTTP ${invite.status()}; подсказка: ${hint}`,
    });
  }

  /**
   * Сценарий AA-900810-001: приглашение эмплои на Email флит-менеджера — окно "INVITE EMPLOYEE",
   * приглашение в списке "Manage Employees" и письмо о регистрации эмплои в ящике.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetManagerInvite({
    fleetManagerInvitePage: employees,
    expectedResult,
  }: FleetManagerInviteFixtures): Promise<void> {
    // Шаг 1: "Invite employee".
    await employees.openInviteModal();
    await employees.checkVisibility(employees.inviteModalTitle, data.expected.inviteModalOpened);
    // Шаг 2: "First name", "Last name", "Email".
    await employees.fillInvitee();
    // Шаг 3: "Send invitation".
    await employees.sendInvitation();
    await employees.checkVisibility(employees.employeeRow, data.expected.invitationListed);
    // Шаг 4: письма флит-менеджеру в ящике.
    const message = await employees.waitForInviteMail();
    const text = message ? employees.readMailText(message) : '';
    if (message) {
      test
        .info()
        .annotations.push({ type: 'invite-mail', description: `Тема: ${message.subject}` });
      await test
        .info()
        .attach('Текст письма флит-менеджеру', { body: text, contentType: 'text/plain' });
    }
    await employees.checkPattern(
      text,
      data.inviteMail.registrationText,
      `Письмо о регистрации эмплои флит-менеджеру${employees.mailPollSummary ? ` (не пришло: ${employees.mailPollSummary})` : ''}`,
      expectedResult,
    );
  }
}
