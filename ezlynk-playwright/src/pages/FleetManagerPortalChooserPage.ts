import type { Locator, Page } from '@playwright/test';
import { FLEET_MANAGER_PORTAL_CHOOSER as data } from '../testdata/fleetManagerPortalChooser.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianPortalChooserPage } from './TechnicianPortalChooserPage.js';

type FleetManagerPortalChooserFixtures = Parameters<
  Parameters<typeof import('../testdata/fleetManagerPortalChooserFixtures.js').test>[2]
>[0];

/**
 * Страница "LOG IN TO EZ LYNK" и страница выбора портала кейса AA-900050-003.
 * Preconditions в отдельном контексте браузера: регистрация и подтверждение логина, вход,
 * "Access now" в блоке FLEET MANAGER и выход из аккаунта через меню пользователя.
 * Шаги входа выполняются в новом контексте, где флит-менеджер не авторизовывался.
 */
export class FleetManagerPortalChooserPage extends TechnicianPortalChooserPage {
  /**
   * Находит видимую ссылку "Logs" боковой панели портала флит-менеджера.
   * @returns Локатор ссылки.
   */
  get logsLink(): Locator {
    return this.page.locator(`a[href="${data.routes.logs}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней флит-менеджер проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new FleetManagerPortalChooserPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /** Строит адрес флит-менеджера кейса (+aa900050-fm-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Входит подтверждённым логином, нажимает "Access now" в блоке FLEET MANAGER, дожидается
   * портала флит-менеджера ("Logs"), проверяет аккаунт флит-менеджера и выходит через меню пользователя.
   * @param email Подтверждённый Email кейса.
   */
  override async prepareAccount(email: string): Promise<void> {
    this.email = email;
    await this.logInConfirmedEmail(email);
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.waitForRoute(data.routes.logs);
    await this.logsLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.checkAccountRole(data.roles.guestFleetManager);
    await this.logOutOfFleetManagerPortal();
  }

  /** Выходит из портала флит-менеджера через меню пользователя и дожидается страницы входа. */
  async logOutOfFleetManagerPortal(): Promise<void> {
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
   * Сценарий AA-900050-003: первый вход флит-менеджера в браузере, где он не авторизовывался,
   * открывает страницу выбора портала с блоками TECHNICIAN и FLEET MANAGER и кнопками "Access now".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetManagerFirstLoginPortalChooser({
    fleetManagerPortalChooserPage: login,
    expectedResult,
  }: FleetManagerPortalChooserFixtures): Promise<void> {
    await login.submitFirstLogin();
    await login.checkVisibility(login.getAccessNowButton('fleetmanager'), expectedResult);
  }
}
