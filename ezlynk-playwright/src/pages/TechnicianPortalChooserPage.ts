import { test, type Locator, type Page } from '@playwright/test';
import { TECHNICIAN_PORTAL_CHOOSER as data } from '../testdata/technicianPortalChooser.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { NewUserPortalChooserPage } from './NewUserPortalChooserPage.js';

type TechnicianPortalChooserFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianPortalChooserFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" и страница выбора портала кейса AA-900050-002.
 * Preconditions в отдельном контексте браузера: регистрация и подтверждение логина, "Access now"
 * в блоке TECHNICIAN, форма "Fill in to complete the registration", Submit и выход из аккаунта.
 * Шаги входа выполняются в новом контексте, где техник не авторизовывался.
 */
export class TechnicianPortalChooserPage extends NewUserPortalChooserPage {
  /** Страница отдельного контекста, в которой техник регистрируется и выходит из аккаунта. */
  protected technicianRegistrant: TechnicianPortalChooserPage | undefined;

  /**
   * Находит индикатор глобальной загрузки приложения.
   * @returns Локатор body во время загрузки.
   */
  get globalLoading(): Locator {
    return this.page.locator('body.global-loading');
  }

  /**
   * Находит кнопку "Got it!" подсказки о переключении приложений.
   * @returns Локатор кнопки.
   */
  get switchAppsHintButton(): Locator {
    return this.page.getByText(data.texts.gotIt, { exact: true });
  }

  /**
   * Находит заголовок меню пользователя портала.
   * @returns Локатор заголовка меню.
   */
  get userMenuHeader(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Log out" меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu .menu-list-item a')
      .filter({ hasText: data.texts.logOut });
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianPortalChooserPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /** Строит адрес техника кейса (+aa900050-tech-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Preconditions: регистрирует и подтверждает свободный логин кейса, затем в том же отдельном контексте
   * готовит аккаунт кейса (prepareAccount) и выходит из аккаунта.
   * @param registrant Страница отдельного контекста регистрации.
   * @returns Email кейса.
   */
  override async registerCaseEmail(registrant: GuestTechnicianRegistrationPage): Promise<string> {
    const email = await super.registerCaseEmail(registrant);
    if (!this.technicianRegistrant) throw new Error('Не создан контекст регистрации аккаунта');
    await this.technicianRegistrant.prepareAccount(email);
    return email;
  }

  /** Значения формы "Fill in to complete the registration"; подклассы других кейсов задают свои. */
  protected readonly technicianFormData: { name: string; phone: string } = data.form;

  /**
   * Готовит аккаунт техника и выходит через меню пользователя.
   * Подклассы других кейсов переопределяют подготовку аккаунта.
   * @param email Подтверждённый Email кейса.
   */
  async prepareAccount(email: string): Promise<void> {
    await this.registerTechnicianAccount(email);
    await this.logOutThroughUserMenu();
  }

  /**
   * Входит подтверждённым логином, нажимает "Access now" в блоке TECHNICIAN, заполняет форму
   * "Fill in to complete the registration" ("Name displayed", "Send replies to", "Contact phone"),
   * нажимает "Submit" и проверяет аккаунт техника.
   * @param email Подтверждённый Email кейса.
   */
  async registerTechnicianAccount(email: string): Promise<void> {
    this.email = email;
    await this.logInConfirmedEmail(email);
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё
    // (под нагрузкой стенда — дольше обычного ожидания элемента).
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.technicianAccessNowButton);
    await this.waitForPortalAfterAccessNow();
    await this.checkAccountRole(data.roles.guest);
    // Стенд не открывает форму сам: страница "Fill in to complete the registration" открывается по её адресу.
    await this.openRoute(data.routes.technicianCreate);
    // Под нагрузкой Angular-приложение иногда не запускается (пустая страница): страница перезагружается.
    const isFormReady = await this.emailInput
      .waitFor({ timeout: data.pageLoadTimeoutMs })
      .then(() => true)
      .catch(() => false);
    if (!isFormReady)
      await test.step(`Открыть форму регистрации заново [путь=${data.routes.technicianCreate}]`, () =>
        this.page.reload({ timeout: data.pageLoadTimeoutMs }));
    await this.checkValue(this.emailInput, email);
    await this.fill(this.nameInput, this.technicianFormData.name);
    await this.fill(this.supportEmailInput, email, { sensitive: true });
    await this.fill(this.phoneInput, this.technicianFormData.phone);
    await this.submitRegistration();
    await this.checkAccountRole(data.roles.technician);
  }

  /**
   * Ждёт портал после "Access now": страница перезагружается через "/" (7–9 с) — дольше обычного ожидания
   * элемента. Под нагрузкой стенда Angular-приложение иногда не запускается (пустая страница) —
   * тогда страница перезагружается один раз.
   */
  async waitForPortalAfterAccessNow(): Promise<void> {
    const portalReady = await this.customersLink
      .waitFor({ timeout: data.pageLoadTimeoutMs })
      .then(() => true)
      .catch(() => false);
    if (portalReady) return;
    await this.page.reload({ timeout: data.pageLoadTimeoutMs });
    await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /** Открывает портал техника и выходит из аккаунта через меню пользователя. */
  async logOutThroughUserMenu(): Promise<void> {
    await this.openRoute(data.routes.customers);
    await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    if (await this.switchAppsHintButton.isVisible()) {
      await this.click(this.switchAppsHintButton);
      await this.waitFor(this.switchAppsHintButton, 'hidden');
    }
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await this.waitForRoute(data.routes.login);
  }

  /**
   * Сценарий AA-900050-002: первый вход техника в браузере, где он не авторизовывался,
   * открывает страницу выбора портала с блоками TECHNICIAN и FLEET MANAGER и кнопками "Access now".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianFirstLoginPortalChooser({
    technicianPortalChooserPage: login,
    expectedResult,
  }: TechnicianPortalChooserFixtures): Promise<void> {
    await login.submitFirstLogin();
    await login.checkVisibility(login.getAccessNowButton('fleetmanager'), expectedResult);
  }
}
