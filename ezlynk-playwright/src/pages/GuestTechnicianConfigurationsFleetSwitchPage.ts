import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_CONFIGURATIONS_FLEET_SWITCH as data } from '../testdata/guestTechnicianConfigurationsFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianConfigurationsFleetSwitchFixtures = Parameters<
  Parameters<
    typeof import('../testdata/guestTechnicianConfigurationsFleetSwitchFixtures.js').test
  >[2]
>[0];

/**
 * Страница "Configurations" портала техника и меню 9dot кейса AA-900065-003.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" открывается стартовая страница кейса "Configurations". Cleanup наследуется.
 */
export class GuestTechnicianConfigurationsFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-003-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит пункт "Configurations" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get configurationsLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page.locator(`a.sidebar-item[href="${data.configurationsRoute}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianConfigurationsFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Configurations".
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.click(this.configurationsLink);
    await this.waitForRoute(data.configurationsRoute);
    await this.checkUrl(this.page, data.configurationsUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-003: на "Configurations" портала техника (гостевой аккаунт техника) шаг 1 открывает
   * меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfigurationsFleetManagerSwitch({
    guestTechnicianConfigurationsFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianConfigurationsFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
