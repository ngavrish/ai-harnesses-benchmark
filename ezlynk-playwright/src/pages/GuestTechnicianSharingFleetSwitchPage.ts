import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_SHARING_FLEET_SWITCH as data } from '../testdata/guestTechnicianSharingFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianSharingFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianSharingFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Sharing to Techs" портала техника и меню 9dot кейса AA-900065-005.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" открывается стартовая страница кейса "Sharing to Techs". Cleanup наследуется.
 */
export class GuestTechnicianSharingFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-005-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит пункт "Sharing To Techs" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get sharingLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page.locator(`a.sidebar-item[href="${data.sharingRoute}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianSharingFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Sharing to Techs".
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.click(this.sharingLink);
    await this.waitForRoute(data.sharingRoute);
    await this.checkUrl(this.page, data.sharingUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-005: на "Sharing to Techs" портала техника (гостевой аккаунт техника) шаг 1 открывает
   * меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSharingFleetManagerSwitch({
    guestTechnicianSharingFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianSharingFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
