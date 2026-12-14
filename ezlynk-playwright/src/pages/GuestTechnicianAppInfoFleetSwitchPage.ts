import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_APP_INFO_FLEET_SWITCH as data } from '../testdata/guestTechnicianAppInfoFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianAppInfoFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianAppInfoFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Technician App Information" портала техника и меню 9dot кейса AA-900065-006.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через группу "Settings" открывается стартовая страница кейса. Cleanup наследуется.
 */
export class GuestTechnicianAppInfoFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-006-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит кнопку группы "Settings" боковой навигации портала техника.
   * @returns Локатор кнопки.
   */
  get settingsButton(): Locator {
    return this.page.getByRole('button', { name: data.settingsTexts.settings }).first();
  }

  /**
   * Находит пункт "Technician App Information" группы "Settings".
   * @returns Локатор ссылки.
   */
  get appInformationLink(): Locator {
    return this.page
      .getByRole('link', { name: data.settingsTexts.appInformation, exact: true })
      .first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianAppInfoFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница
   * "Technician App Information"; группа "Settings" раскрывается кликом, если она свёрнута.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.settingsButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.settingsButton, 'aria-expanded')) !== 'true')
      await this.click(this.settingsButton);
    await this.click(this.appInformationLink);
    // У гостевого техника стенд перенаправляет на /wp/technician/create (см. AA-900065-006-mismatch.md):
    // проверка адреса показывает фактическую страницу вместо таймаута ожидания маршрута.
    await this.checkUrl(this.page, data.appInformationUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-006: на "Technician App Information" портала техника (гостевой аккаунт техника)
   * шаг 1 открывает меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAppInfoFleetManagerSwitch({
    guestTechnicianAppInfoFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianAppInfoFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
