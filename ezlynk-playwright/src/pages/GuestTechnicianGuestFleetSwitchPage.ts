import type { Page } from '@playwright/test';
import { GUEST_TECHNICIAN_GUEST_FLEET_SWITCH as data } from '../testdata/guestTechnicianGuestFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianNoFleetSwitchPage } from './GuestTechnicianNoFleetSwitchPage.js';

type GuestTechnicianGuestFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianGuestFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Customers" портала техника и меню 9dot кейса AA-900066-002.
 * Preconditions: в отдельном контексте браузера логин кейса регистрируется и подтверждается, пользователь входит,
 * нажимает "Access now" в FLEET MANAGER (гостевой аккаунт флит-менеджера) и выходит; в контексте теста
 * пользователь снова входит и нажимает "Access now" в TECHNICIAN (гостевой аккаунт техника) — открывается
 * стартовая страница "Customers". Cleanup наследуется от AA-900065-001.
 */
export class GuestTechnicianGuestFleetSwitchPage extends GuestTechnicianNoFleetSwitchPage {
  /** Строит адрес кейса (+aa900066-2-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется, подтверждается
   * и получает гостевой аккаунт флит-менеджера.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianGuestFleetSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions в отдельном контексте: вход подтверждённым логином, "Access now" в FLEET MANAGER (гостевой
   * аккаунт флит-менеджера), портал "Logs" и выход через меню пользователя.
   * @param email Подтверждённый Email кейса.
   */
  override async prepareAccount(email: string): Promise<void> {
    this.email = email;
    await this.logInConfirmedEmail(email);
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.getAccessNowButton('fleetmanager'));
    await this.waitForPortal(this.logsLink);
    await this.checkAccountRole(data.roles.guestFleetManager);
    await this.logOutOfFleetManagerPortal();
  }

  /**
   * Preconditions в контексте теста: вход подтверждённым логином, "Access now" в TECHNICIAN (гостевой аккаунт
   * техника) и стартовая страница "Customers"; у пользователя есть гостевые аккаунты техника и флит-менеджера.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await this.logInConfirmedEmail(this.email);
    await this.waitForRoute(data.routes.onboarding);
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.getAccessNowButton('technician'));
    await this.waitForPortal(this.customersLink);
    await this.checkUrl(this.page, data.customersUrl);
    await this.checkAccountRole(data.roles.guestTechnician);
    await this.checkAccountRole(data.roles.guestFleetManager);
  }

  /**
   * Сценарий AA-900066-002: гостевой техник с гостевым аккаунтом флит-менеджера на "Customers" открывает 9dot
   * (проверка 1.1) и выбирает "Fleet Manager" (проверка 2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkGuestFleetAccountSwitch({
    guestTechnicianGuestFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianGuestFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchWithoutFleetAccount(expectedResult);
  }
}
