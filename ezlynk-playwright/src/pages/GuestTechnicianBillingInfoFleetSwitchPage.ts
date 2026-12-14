import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_BILLING_INFO_FLEET_SWITCH as data } from '../testdata/guestTechnicianBillingInfoFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianBillingInfoFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianBillingInfoFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Billing Info" портала техника и меню 9dot кейса AA-900065-011.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через меню профиля в верхнем меню → "Billing info" открывается стартовая
 * страница кейса. Cleanup наследуется.
 */
export class GuestTechnicianBillingInfoFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-011-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит меню профиля пользователя в верхнем меню: клик открывает выпадающее меню.
   * @returns Локатор заголовка меню профиля.
   */
  get userProfileToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header').first();
  }

  /**
   * Находит пункт "Billing info" выпадающего меню профиля.
   * @returns Локатор пункта меню.
   */
  get billingInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.profileTexts.billingInfo })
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
    const registrant = new GuestTechnicianBillingInfoFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Входит подтверждённым логином. Под нагрузкой стенд иногда не применяет первое "Confirm login"
   * и продолжает отвечать кодом неподтверждённого логина (401.0.6): тогда ссылка из письма
   * открывается повторно (подтверждение идемпотентно), после чего вход ожидается как обычно.
   * @param email Подтверждённый Email кейса.
   */
  override async logInConfirmedEmail(email: string): Promise<void> {
    for (let attempt = 1; attempt <= data.unconfirmedLoginAttempts; attempt++) {
      const code = await this.submitLogin(email);
      if (code === data.loginCodes.ok) return;
      if (code !== data.loginCodes.unconfirmed) break;
    }
    await this.confirmEmail(email);
    await super.logInConfirmedEmail(email);
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Billing Info";
   * перед навигацией дожидается загрузки списка клиентов (спиннер) и закрывает подсказку переключения порталов.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
    await this.userProfileToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.userProfileToggle);
    await this.click(this.billingInfoMenuItem);
    await this.waitForRoute(data.billingInfoRoute);
    await this.checkUrl(this.page, data.billingInfoUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-011: на "Billing Info" портала техника (гостевой аккаунт техника) шаг 1
   * открывает меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBillingInfoFleetManagerSwitch({
    guestTechnicianBillingInfoFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianBillingInfoFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
