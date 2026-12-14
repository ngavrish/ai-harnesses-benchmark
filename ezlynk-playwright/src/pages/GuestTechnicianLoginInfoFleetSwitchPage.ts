import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_LOGIN_INFO_FLEET_SWITCH as data } from '../testdata/guestTechnicianLoginInfoFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianLoginInfoFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianLoginInfoFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Login Information" портала техника и меню 9dot кейса AA-900065-010.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через меню профиля в верхнем меню → "Login info" открывается стартовая
 * страница кейса. Cleanup наследуется.
 */
export class GuestTechnicianLoginInfoFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-010-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит меню профиля пользователя в верхнем меню: клик открывает выпадающее меню.
   * @returns Локатор заголовка меню профиля.
   */
  get userProfileToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header').first();
  }

  /**
   * Находит пункт "Login info" выпадающего меню профиля.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.profileTexts.loginInfo })
      .first();
  }

  /**
   * Находит спиннер загрузки списка клиентов: пока он виден, клики по навигации теряются.
   * @returns Локатор видимого спиннера.
   */
  get visibleSpinner(): Locator {
    return this.page.locator('.loading-spinner-container-new:visible').first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianLoginInfoFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Login Information";
   * перед навигацией дожидается загрузки списка клиентов (спиннер) и закрывает подсказку переключения порталов.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
    await this.userProfileToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.userProfileToggle);
    await this.click(this.loginInfoMenuItem);
    await this.waitForRoute(data.loginInfoRoute);
    await this.checkUrl(this.page, data.loginInfoUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-010: на "Login Information" портала техника (гостевой аккаунт техника) шаг 1
   * открывает меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLoginInfoFleetManagerSwitch({
    guestTechnicianLoginInfoFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianLoginInfoFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
