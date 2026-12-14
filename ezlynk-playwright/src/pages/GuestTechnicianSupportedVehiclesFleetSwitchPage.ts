import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_SUPPORTED_VEHICLES_FLEET_SWITCH as data } from '../testdata/guestTechnicianSupportedVehiclesFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianSupportedVehiclesFleetSwitchFixtures = Parameters<
  Parameters<
    typeof import('../testdata/guestTechnicianSupportedVehiclesFleetSwitchFixtures.js').test
  >[2]
>[0];

/**
 * Страница "Supported Vehicles" портала техника и меню 9dot кейса AA-900065-008.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через группу "Help" → "Supported Vehicles" открывается стартовая страница кейса.
 * Cleanup наследуется.
 */
export class GuestTechnicianSupportedVehiclesFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-008-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит кнопку группы "Help" боковой навигации портала техника.
   * @returns Локатор кнопки.
   */
  get helpButton(): Locator {
    return this.page.getByRole('button', { name: data.helpTexts.help }).first();
  }

  /**
   * Находит пункт "Supported Vehicles" группы "Help".
   * @returns Локатор ссылки.
   */
  get supportedVehiclesLink(): Locator {
    return this.page
      .getByRole('link', { name: data.helpTexts.supportedVehicles, exact: true })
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
    const registrant = new GuestTechnicianSupportedVehiclesFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Supported Vehicles";
   * перед навигацией дожидается загрузки списка клиентов (спиннер), группа "Help" раскрывается кликом,
   * если она свёрнута.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
    await this.helpButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.helpButton, 'aria-expanded')) !== 'true')
      await this.click(this.helpButton);
    await this.click(this.supportedVehiclesLink);
    await this.waitForRoute(data.supportedVehiclesRoute);
    await this.checkUrl(this.page, data.supportedVehiclesUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-008: на "Supported Vehicles" портала техника (гостевой аккаунт техника) шаг 1
   * открывает меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSupportedVehiclesFleetManagerSwitch({
    guestTechnicianSupportedVehiclesFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianSupportedVehiclesFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
