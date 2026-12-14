import type { Page } from '@playwright/test';
import { GUEST_TECHNICIAN_NO_FLEET_SWITCH as data } from '../testdata/guestTechnicianNoFleetSwitch.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type GuestTechnicianNoFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianNoFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Customers" портала техника и меню 9dot кейса AA-900066-001.
 * Preconditions: в отдельном контексте браузера логин кейса регистрируется и подтверждается; в контексте теста
 * пользователь входит и нажимает "Access now" в TECHNICIAN (гостевой аккаунт техника, аккаунта флит-менеджера
 * нет) — открывается стартовая страница "Customers". Cleanup наследуется от AA-900065-001.
 */
export class GuestTechnicianNoFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900066-1-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianNoFleetSwitchPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions в контексте теста: вход подтверждённым логином, "Access now" в TECHNICIAN (гостевой аккаунт
   * техника) и стартовая страница "Customers"; проверяет, что аккаунта флит-менеджера у пользователя нет.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await this.logInConfirmedEmail(this.email);
    await this.waitForRoute(data.routes.onboarding);
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.storeLinks.first().waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.getAccessNowButton('technician'));
    await this.waitForPortal(this.customersLink);
    await this.checkUrl(this.page, data.customersUrl);
    await this.checkAccountRole(data.roles.guestTechnician);
    for (const role of data.roles.fleetManagerRoles) {
      await this.checkAccountRole(role, { not: true });
    }
  }

  /**
   * Шаги кейса на "Customers": шаг 1 открывает меню 9dot — проверка 1.1 (опция "Fleet Manager");
   * шаг 2 выбирает "Fleet Manager" — проверка 2.1 (портал флит-менеджера).
   * @param expectedResult Текст ожидаемого результата 2.1 для финальной проверки.
   */
  async checkSwitchWithoutFleetAccount(expectedResult: string): Promise<void> {
    // Шаг 1: кнопка 9dot в верхнем меню.
    await this.click(this.switchPortalToggle);
    const fleetManagerItem = this.getPortalItem(data.texts.fleetManager);
    await this.checkVisibility(fleetManagerItem, data.expected.fleetManagerOption);
    // Шаг 2: опция "Fleet Manager".
    await this.click(fleetManagerItem);
    await this.waitForPortal(this.logsLink);
    await this.checkUrl(this.page, data.logsUrl, {}, data.expected.fleetManagerPortal);
    await this.checkVisibility(this.logsLink, data.expected.fleetManagerPortal);
    await this.checkText(this.portalTitle, data.fleetManagerPortalTitle, expectedResult);
  }

  /**
   * Сценарий AA-900066-001: гостевой техник без аккаунта флит-менеджера на "Customers" открывает 9dot
   * (проверка 1.1) и выбирает "Fleet Manager" (проверка 2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNoFleetAccountSwitch({
    guestTechnicianNoFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianNoFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchWithoutFleetAccount(expectedResult);
  }
}
