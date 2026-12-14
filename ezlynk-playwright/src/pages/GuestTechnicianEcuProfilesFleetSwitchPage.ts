import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_ECU_PROFILES_FLEET_SWITCH as data } from '../testdata/guestTechnicianEcuProfilesFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianEcuProfilesFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianEcuProfilesFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "ECU Profiles" портала техника и меню 9dot кейса AA-900065-002.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" открывается стартовая страница кейса "ECU Profiles". Cleanup наследуется.
 */
export class GuestTechnicianEcuProfilesFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-002-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит пункт "ECU Profiles" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get ecuProfilesLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page.locator(`a.sidebar-item[href="${data.ecuProfilesRoute}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianEcuProfilesFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "ECU Profiles".
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.click(this.ecuProfilesLink);
    await this.waitForRoute(data.ecuProfilesRoute);
    await this.checkUrl(this.page, data.ecuProfilesUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-002: на "ECU Profiles" портала техника (гостевой аккаунт техника) шаг 1 открывает
   * меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEcuProfilesFleetManagerSwitch({
    guestTechnicianEcuProfilesFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianEcuProfilesFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
