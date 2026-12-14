import { test, type Locator, type Page } from '@playwright/test';
import { GUEST_TECHNICIAN_FLEET_SWITCH as data } from '../testdata/guestTechnicianFleetSwitch.js';
import { FleetManagerPortalChooserPage } from './FleetManagerPortalChooserPage.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type GuestTechnicianFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Customers" портала техника и меню 9dot кейса AA-900065-001.
 * Preconditions: в отдельном контексте браузера логин кейса регистрируется и подтверждается; в контексте теста
 * пользователь входит, нажимает "Access now" в FLEET MANAGER, затем в меню 9dot выбирает "Technician"
 * (создаётся гостевой аккаунт техника) — открывается стартовая страница "Customers".
 */
export class GuestTechnicianFleetSwitchPage extends FleetManagerPortalChooserPage {
  /** Строит адрес кейса (+aa900065-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит кнопку 9dot в верхнем меню портала.
   * @returns Локатор кнопки.
   */
  get switchPortalToggle(): Locator {
    return this.page.locator('.main-navbar app-switch-portal .switch-portal-toggle');
  }

  /**
   * Находит открытое меню переключения порталов 9dot.
   * @returns Локатор меню.
   */
  get switchPortalMenu(): Locator {
    return this.page.locator('.switch-portal-container');
  }

  /**
   * Находит заголовок меню 9dot ("Applications").
   * @returns Локатор заголовка.
   */
  get switchPortalMenuTitle(): Locator {
    return this.switchPortalMenu.locator('.switch-portal-title');
  }

  /**
   * Находит пункт меню 9dot по названию.
   * @param name Название пункта.
   * @returns Локатор пункта.
   */
  getPortalItem(name: RegExp): Locator {
    return this.switchPortalMenu
      .locator('.switch-portal .portal')
      .filter({ has: this.page.locator('.portal-name', { hasText: name }) });
  }

  /**
   * Находит заголовок портала в шапке (" FLEET MANAGER " у флит-менеджера).
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianFleetSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * В отдельном контексте аккаунты не готовятся: "Access now" в FLEET MANAGER и выбор "Technician" в 9dot
   * выполняются в контексте теста, чтобы пользователь остался авторизован на "Customers".
   * @param email Подтверждённый Email кейса.
   */
  override async prepareAccount(email: string): Promise<void> {
    this.email = email;
  }

  /** Закрывает подсказку "Got it!" о переключении приложений, если она перекрывает шапку портала. */
  async closeSwitchAppsHint(): Promise<void> {
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    if (!(await this.switchAppsHintButton.isVisible())) return;
    await this.click(this.switchAppsHintButton);
    await this.waitFor(this.switchAppsHintButton, 'hidden');
  }

  /**
   * Дожидается загруженного портала. Под нагрузкой стенда Angular-приложение иногда не запускается после
   * перезагрузки страницы — тогда страница перезагружается один раз.
   * @param ready Элемент, появляющийся после загрузки портала.
   */
  async waitForPortal(ready: Locator): Promise<void> {
    await test.step(`Дождаться загрузки портала [элемент=${ready}]`, async () => {
      const loaded = await ready
        .waitFor({ timeout: data.pageLoadTimeoutMs })
        .then(() => true)
        .catch(() => false);
      if (!loaded) {
        await this.page.reload({ timeout: data.pageLoadTimeoutMs });
        await ready.waitFor({ timeout: data.pageLoadTimeoutMs });
      }
    });
    await this.closeSwitchAppsHint();
  }

  /**
   * Выбирает портал в меню 9dot (подготовка и Cleanup) и дожидается его загрузки.
   * @param name Название пункта меню 9dot.
   * @param ready Элемент, появляющийся после загрузки портала.
   */
  async selectPortal(name: RegExp, ready: Locator): Promise<void> {
    await this.closeSwitchAppsHint();
    await this.click(this.switchPortalToggle);
    await this.waitFor(this.switchPortalMenu);
    await this.click(this.getPortalItem(name));
    await this.waitForPortal(ready);
  }

  /**
   * Preconditions в контексте теста: вход подтверждённым логином, "Access now" в FLEET MANAGER (гостевой
   * аккаунт флит-менеджера), 9dot "Technician" (гостевой аккаунт техника) и стартовая страница "Customers".
   */
  async openGuestTechnicianPortal(): Promise<void> {
    await this.logInConfirmedEmail(this.email);
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.waitForPortal(this.logsLink);
    await this.checkAccountRole(data.roles.guestFleetManager);
    await this.selectPortal(data.texts.technician, this.customersLink);
    await this.checkAccountRole(data.roles.guestTechnician);
    await this.checkUrl(this.page, data.customersUrl);
  }

  /**
   * Cleanup: из портала флит-менеджера возвращается в портал техника через 9dot (Cleanup кейса), выходит
   * через меню пользователя; базовая уборка закрывает контекст регистрации и удаляет письма кейса.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed()) {
      if ((await this.logsLink.isVisible()) && (await this.switchPortalToggle.isVisible())) {
        await test.step(`Открыть портал техника через 9dot [адрес=${this.page.url()}]`, () =>
          this.selectPortal(data.texts.technician, this.customersLink));
      }
      if (await this.customersLink.isVisible()) {
        await test.step(`Открыть меню пользователя портала техника [адрес=${this.page.url()}]`, () =>
          this.logOutThroughUserMenu());
      }
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900065-001: на "Customers" портала техника (гостевой аккаунт техника) шаг 1 открывает меню
   * 9dot — проверки 1.1 (меню переключения порталов) и 1.2 (опция "Fleet Manager"); шаг 2 выбирает
   * "Fleet Manager" — проверка 2.1 (портал флит-менеджера).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetManagerSwitch({
    guestTechnicianFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }

  /**
   * Шаги кейса на текущей странице портала техника: шаг 1 открывает меню 9dot — проверки 1.1 (меню
   * переключения порталов) и 1.2 (опция "Fleet Manager"); шаг 2 выбирает "Fleet Manager" — проверка 2.1
   * (портал флит-менеджера).
   * @param expectedResult Текст ожидаемого результата 2.1 для финальной проверки.
   */
  async checkSwitchToFleetManager(expectedResult: string): Promise<void> {
    // Шаг 1: кнопка 9dot в верхнем меню.
    await this.click(this.switchPortalToggle);
    await this.checkVisibility(this.switchPortalMenu, data.expected.menuOpened);
    await this.checkText(
      this.switchPortalMenuTitle,
      data.texts.menuTitle,
      data.expected.menuOpened,
    );
    const fleetManagerItem = this.getPortalItem(data.texts.fleetManager);
    await this.checkVisibility(fleetManagerItem, data.expected.fleetManagerOption);
    // Шаг 2: опция "Fleet Manager".
    await this.click(fleetManagerItem);
    await this.waitForPortal(this.logsLink);
    await this.checkUrl(this.page, data.logsUrl, {}, data.expected.fleetManagerPortal);
    await this.checkVisibility(this.logsLink, data.expected.fleetManagerPortal);
    await this.checkText(this.portalTitle, data.fleetManagerPortalTitle, expectedResult);
  }
}
