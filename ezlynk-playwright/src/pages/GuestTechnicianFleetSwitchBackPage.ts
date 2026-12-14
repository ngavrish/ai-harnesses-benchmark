import { test, type Page } from '@playwright/test';
import { GUEST_TECHNICIAN_FLEET_SWITCH_BACK as data } from '../testdata/guestTechnicianFleetSwitchBack.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';

type GuestTechnicianFleetSwitchBackFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianFleetSwitchBackFixtures.js').test>[2]
>[0];

/**
 * Страница "Customers" портала техника и меню 9dot кейса AA-900066-003.
 * Preconditions наследуются от AA-900065-001: в отдельном контексте логин регистрируется и подтверждается;
 * в контексте теста пользователь входит, нажимает "Access now" в FLEET MANAGER, затем выбирает в 9dot
 * "Technician" (гостевой аккаунт техника) — открывается "Customers".
 * Cleanup: выход из портала флит-менеджера, чтобы он остался последним выбранным порталом логина.
 */
export class GuestTechnicianFleetSwitchBackPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900066-3-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianFleetSwitchBackPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Шаги кейса на "Customers": шаг 1 открывает меню 9dot — проверка 1.1 (опция "Fleet Manager");
   * шаг 2 выбирает "Fleet Manager" — проверка 2.1 (портал флит-менеджера).
   * @param expectedResult Текст ожидаемого результата 2.1 для финальной проверки.
   */
  async checkSwitchBackToFleetManager(expectedResult: string): Promise<void> {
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
   * Cleanup: оставаясь в портале флит-менеджера, выходит через меню пользователя (последним выбранным
   * порталом логина остаётся портал флит-менеджера); базовая уборка закрывает контекст регистрации
   * и удаляет письма кейса. Если тест упал в портале техника, базовая уборка выходит из него.
   */
  override async cleanCase(): Promise<void> {
    if (!this.page.isClosed() && (await this.logsLink.isVisible())) {
      await test.step(`Открыть меню пользователя портала флит-менеджера и выйти [адрес=${this.page.url()}]`, () =>
        this.logOutOfFleetManagerPortal());
    }
    await super.cleanCase();
  }

  /**
   * Сценарий AA-900066-003: гостевой техник (создан через 9dot из портала флит-менеджера) на "Customers"
   * открывает 9dot (проверка 1.1) и выбирает "Fleet Manager" (проверка 2.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFleetSwitchBack({
    guestTechnicianFleetSwitchBackPage: portal,
    expectedResult,
  }: GuestTechnicianFleetSwitchBackFixtures): Promise<void> {
    await portal.checkSwitchBackToFleetManager(expectedResult);
  }
}
