import { test, type Locator, type Page } from '@playwright/test';
import { GUEST_TECHNICIAN_FLEET_EMPLOYEE_SWITCH as data } from '../testdata/guestTechnicianFleetEmployeeSwitch.js';
import { GuestTechnicianFleetSwitchBackPage } from './GuestTechnicianFleetSwitchBackPage.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { PortalSwitchPage } from './PortalSwitchPage.w8.js';

type GuestTechnicianFleetEmployeeSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianFleetEmployeeSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Customers" портала техника и меню 9dot кейса AA-900066-004 глазами эмплои флит-менеджера.
 * Preconditions в отдельном контексте браузера: логин флит-менеджера регистрируется и подтверждается, флит-менеджер
 * входит, нажимает "Access now" в FLEET MANAGER, заполняет аккаунт и приглашает эмплои через "INVITE EMPLOYEE"
 * страницы "Employees"; эмплои принимает приглашение по письму с паролем TEST_PASSWORD. В контексте теста эмплои
 * входит, нажимает "Access now" в FLEET MANAGER и выбирает в 9dot "Technician" (гостевой аккаунт техника) —
 * открывается "Customers". Cleanup (наследуется): выход из портала флит-менеджера.
 */
export class GuestTechnicianFleetEmployeeSwitchPage extends GuestTechnicianFleetSwitchBackPage {
  /** Строит адрес флит-менеджера кейса (+aa900066-4-fm-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Email эмплои флит-менеджера, под которым выполняются шаги кейса. */
  employeeEmail = '';

  /** Страница отдельного контекста, на которой готовятся флит-менеджер и эмплои. */
  private employeeRegistrant: GuestTechnicianFleetEmployeeSwitchPage | undefined;

  /** Форма аккаунта флит-менеджера и приглашение эмплои в отдельном контексте. */
  private fleetManager: PortalSwitchPage | undefined;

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
   * Создаёт страницу отдельного контекста того же класса: на ней готовятся флит-менеджер и эмплои.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianFleetEmployeeSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    this.employeeRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: регистрирует флит-менеджера, готовит эмплои в отдельном контексте и возвращает Email эмплои —
   * под ним выполняются шаги кейса.
   * @param registrant Страница отдельного контекста регистрации.
   * @returns Email эмплои флит-менеджера.
   */
  override async registerCaseEmail(registrant: GuestTechnicianRegistrationPage): Promise<string> {
    await super.registerCaseEmail(registrant);
    if (!this.employeeRegistrant?.employeeEmail)
      throw new Error('Подготовка: эмплои флит-менеджера не подготовлен');
    this.employeeEmail = this.employeeRegistrant.employeeEmail;
    return this.employeeEmail;
  }

  /** Закрывает окно "EZ LYNK ELD subscription not active", когда оно перекрывает портал флит-менеджера. */
  async handleSubscriptionModal(): Promise<void> {
    await this.page.addLocatorHandler(this.subscriptionModalText, async () => {
      // app-button теряет клик раньше 300 мс после отрисовки.
      const shownAt = await this.page.evaluate(() => performance.now());
      await this.page.waitForFunction(
        (since) => performance.now() >= since,
        shownAt + data.buttonClickDelayMs,
      );
      await this.click(this.subscriptionCloseButton);
    });
  }

  /**
   * Дожидается загруженной страницы выбора портала: "Access now" теряет клик до загрузки пользователя, а ссылки
   * магазинов приложений появляются после неё. Под нагрузкой стенда Angular-приложение иногда не запускается
   * (белая страница) — тогда страница перезагружается один раз.
   */
  async waitForOnboarding(): Promise<void> {
    await this.waitForRoute(data.routes.onboarding);
    await test.step(`Дождаться загрузки страницы выбора портала [путь=${data.routes.onboarding}]`, async () => {
      const loaded = await this.storeLinks
        .first()
        .waitFor({ timeout: data.pageLoadTimeoutMs })
        .then(() => true)
        .catch(() => false);
      if (!loaded) {
        await this.page.reload({ timeout: data.pageLoadTimeoutMs });
        await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
      }
    });
  }

  /**
   * Preconditions в отдельном контексте: флит-менеджер входит, нажимает "Access now" в FLEET MANAGER, заполняет
   * аккаунт флит-менеджера и приглашает эмплои через "INVITE EMPLOYEE" страницы "Employees"; эмплои принимает
   * приглашение по ссылке письма и задаёт пароль TEST_PASSWORD.
   * @param email Подтверждённый Email флит-менеджера.
   */
  override async prepareAccount(email: string): Promise<void> {
    this.email = email;
    this.employeeEmail = data.buildEmployeeEmail(test.info().repeatEachIndex);
    await this.handleSubscriptionModal();
    await this.logInConfirmedEmail(email);
    await this.waitForOnboarding();
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.waitForPortal(this.logsLink);
    const fleetManager = new PortalSwitchPage(this.page, data.readEnv('WEB_BASE_URL'));
    this.fleetManager = fleetManager;
    fleetManager.party = data.buildFleetManagerParty();
    fleetManager.invitee = data.invitee;
    fleetManager.employeeEmail = this.employeeEmail;
    await fleetManager.registerFleetManagerAccount();
    await this.waitForPortal(this.logsLink);
    const inviteUrl = await this.resolveInviteUrl(await fleetManager.sendFleetInvite());
    await fleetManager.confirmEmployeeInvite(inviteUrl);
  }

  /**
   * Раскрывает ссылку письма-приглашения: трекер sendgrid отвечает редиректом на /account/confirmEmail стенда.
   * Переход браузера через трекер иногда висит, поэтому адрес стенда читается запросом без перехода.
   * @param url Ссылка "Complete registration" из письма.
   * @returns Адрес страницы стенда (или исходная ссылка, если она уже ведёт на стенд).
   */
  async resolveInviteUrl(url: string): Promise<string> {
    if (new URL(url).origin === new URL(data.readEnv('WEB_BASE_URL')).origin) return url;
    return test.step(`Прочитать адрес ссылки письма-приглашения [хост=${new URL(url).host}]`, async () => {
      const failures: string[] = [];
      for (let attempt = 1; attempt <= data.inviteRedirect.attempts; attempt++) {
        try {
          const response = await this.page.request.get(url, {
            maxRedirects: 0,
            failOnStatusCode: false,
            timeout: data.inviteRedirect.timeoutMs,
          });
          const location = response.headers()['location'];
          if (location) return new URL(location, url).href;
          failures.push(`HTTP ${response.status()} без Location`);
        } catch (error) {
          failures.push(String(error));
        }
      }
      throw new Error(`Подготовка: ссылка письма-приглашения не раскрыта: ${failures.join(' | ')}`);
    });
  }

  /**
   * Preconditions в контексте теста: эмплои входит, нажимает "Access now" в FLEET MANAGER (аккаунт эмплои
   * флит-менеджера), выбирает в 9dot "Technician" (гостевой аккаунт техника) — открывается "Customers".
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await this.handleSubscriptionModal();
    await this.logInConfirmedEmail(this.email);
    await this.waitForOnboarding();
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.waitForPortal(this.logsLink);
    await this.checkAccountRole(data.roles.fleetManagerEmployee);
    await this.selectPortal(data.texts.technician, this.customersLink);
    await this.checkAccountRole(data.roles.guestTechnician);
    await this.checkUrl(this.page, data.customersUrl);
  }

  /**
   * Шаги кейса на "Customers": шаг 1 открывает меню 9dot — проверка 1.1 (опция "Fleet Manager");
   * шаг 2 выбирает "Fleet Manager" — проверка 2.1 (портал флит-менеджера).
   * @param expectedResult Текст ожидаемого результата 2.1 для финальной проверки.
   */
  async checkEmployeeSwitchToFleetManager(expectedResult: string): Promise<void> {
    // Шаг 1: кнопка 9dot в верхнем меню.
    await this.click(this.switchPortalToggle);
    const fleetManagerItem = this.getPortalItem(data.texts.fleetManager);
    await this.checkVisibility(fleetManagerItem, data.expected.fleetManagerOption);
    // Шаг 2: опция "Fleet Manager".
    await this.click(fleetManagerItem);
    await this.waitForPortal(this.logsLink);
    await this.checkUrl(this.page, data.logsUrl, {}, data.expected.fleetManagerPortal);
    await this.checkVisibility(this.logsLink, data.expected.fleetManagerPortal);
    await this.checkText(this.portalTitle, data.fleetManagerPortalTitle, expectedResult);
  }

  /**
   * Cleanup: базовая уборка выходит из портала флит-менеджера (он остаётся последним выбранным порталом
   * логина эмплои) и закрывает контекст подготовки; затем удаляются письма-приглашения эмплои.
   */
  override async cleanCase(): Promise<void> {
    await super.cleanCase();
    // Приглашение отправляет страница контекста подготовки — её список писем и удаляется.
    await (this.employeeRegistrant ?? this).fleetManager?.deleteCaseInviteMails();
  }

  /**
   * Сценарий AA-900066-004: эмплои флит-менеджера в гостевом аккаунте техника на "Customers" открывает 9dot
   * (проверка 1.1) и выбирает "Fleet Manager" (проверка 2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetEmployeeSwitch({
    guestTechnicianFleetEmployeeSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianFleetEmployeeSwitchFixtures): Promise<void> {
    await portal.checkEmployeeSwitchToFleetManager(expectedResult);
  }
}
