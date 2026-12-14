import { test, type Locator, type Page } from '@playwright/test';
import { CONFIRMED_TECHNICIAN_ACCESS as data } from '../testdata/confirmedTechnicianAccess.js';
import { FleetManagerPortalChooserPage } from './FleetManagerPortalChooserPage.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type ConfirmedTechnicianAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/confirmedTechnicianAccessFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK", страница выбора портала и портал техника кейса AA-900063-001.
 * Preconditions в отдельном контексте браузера: регистрация и подтверждение логина, "Access now"
 * в TECHNICIAN, форма "Fill in to complete the registration", Submit, затем "Access now" в FLEET MANAGER
 * на странице выбора портала и выход. Шаги входа и "Access now" в TECHNICIAN выполняются в новом контексте.
 */
export class ConfirmedTechnicianAccessPage extends FleetManagerPortalChooserPage {
  /** Строит адрес кейса (+aa900063-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /** Блок страницы выбора портала, "Access now" которого нажимает шаг 4 кейса. */
  protected readonly caseMode: 'technician' | 'fleetmanager' = 'technician';

  /**
   * Находит заголовок портала в шапке (" TECHNICIAN | <Name displayed> ").
   * @returns Локатор заголовка.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней готовятся аккаунты кейса.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new ConfirmedTechnicianAccessPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions в отдельном контексте: делает логин подтверждённым техником, затем открывает страницу
   * выбора портала, нажимает "Access now" в FLEET MANAGER, дожидается портала флит-менеджера и выходит.
   * @param email Подтверждённый Email кейса.
   */
  override async prepareAccount(email: string): Promise<void> {
    await this.registerTechnicianAccount(email);
    // После Submit стенд остаётся в портале техника: страница выбора портала открывается по её адресу.
    await this.openRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.waitForRoute(data.routes.logs);
    await this.logsLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.checkAccountRole(data.roles.guestFleetManager);
    await this.logOutOfFleetManagerPortal();
  }

  /** Шаги 1–3: Email, Password, "Log in" и проверка 3.1 (страница выбора портала). */
  async submitCaseLogin(): Promise<void> {
    // Шаг 1: Email.
    await this.fill(this.loginEmailInput, this.email, { sensitive: true });
    // Шаг 2: Password.
    await this.fill(this.loginPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    await this.checkValue(this.loginEmailInput, this.email);
    // Шаг 3: "Log in".
    await this.waitForClickDelay();
    await this.click(this.logInSubmitButton);
    await this.waitForRoute(data.routes.portal);
    await this.checkUrl(this.page, data.portalChooserUrl, {}, data.expected.portalChooser);
    await this.checkVisibility(
      [this.modeSelector, this.getAccessNowButton(this.caseMode)],
      data.expected.portalChooser,
    );
  }

  /**
   * Шаг 4: "Access now" в блоке TECHNICIAN и проверки 4.1: открыт портал техника ("Customers"),
   * у пользователя подтверждённый аккаунт техника, гостевого аккаунта техника нет.
   * Заголовок портала с "Name displayed" аккаунта проверяет сценарий кейса последним ассертом.
   */
  async openTechnicianAccess(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.storeLinks.first());
    await this.click(this.getAccessNowButton('technician'));
    // После клика страница перезагружается через "/" и только потом открывает портал техника.
    await this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.checkUrl(this.page, data.customersUrl, {}, data.expected.technicianPortal);
    await this.checkVisibility(this.customersLink, data.expected.technicianPortal);
    await this.checkAccountRole(data.roles.technician, {}, data.expected.technicianPortal);
    await this.checkAccountRole(
      data.roles.guestTechnician,
      { not: true },
      data.expected.technicianPortal,
    );
  }

  /**
   * Cleanup: из портала техника выходит через меню пользователя, иначе — базовый выход
   * (страница выбора портала или сброс сессии); закрывает контекст регистрации и удаляет письма.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.customersLink.isVisible())) {
      await test.step(`Открыть меню пользователя портала техника [адрес=${this.page.url()}]`, () =>
        this.logOutThroughUserMenu());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900063-001: пользователь с подтверждёнными аккаунтами техника и флит-менеджера входит
   * в новом профиле браузера и на странице выбора портала нажимает "Access now" в TECHNICIAN —
   * открывается портал техника с его подтверждённым аккаунтом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfirmedTechnicianAccess({
    confirmedTechnicianAccessPage: login,
    expectedResult,
  }: ConfirmedTechnicianAccessFixtures): Promise<void> {
    await login.submitCaseLogin();
    await login.openTechnicianAccess();
    await login.checkText(login.portalTitle, data.technicianPortalTitle, expectedResult);
  }
}
