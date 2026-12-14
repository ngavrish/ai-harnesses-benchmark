import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_AUTO_LYNK_FLEET_SWITCH as data } from '../testdata/guestTechnicianAutoLynkFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianAutoLynkFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianAutoLynkFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Auto Lynk" портала техника и меню 9dot кейса AA-900065-004.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" открывается стартовая страница кейса "Auto Lynk". Cleanup наследуется.
 */
export class GuestTechnicianAutoLynkFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-004-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит пункт "Auto Lynk" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get autoLynkLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page.locator(`a.sidebar-item[href="${data.autoLynkRoute}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianAutoLynkFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Auto Lynk".
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.click(this.autoLynkLink);
    await this.waitForRoute(data.autoLynkRoute);
    await this.checkUrl(this.page, data.autoLynkUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-004: на "Auto Lynk" портала техника (гостевой аккаунт техника) шаг 1 открывает
   * меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoLynkFleetManagerSwitch({
    guestTechnicianAutoLynkFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianAutoLynkFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
