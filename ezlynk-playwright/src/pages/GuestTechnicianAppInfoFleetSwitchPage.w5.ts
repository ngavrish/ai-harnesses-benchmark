import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_APP_INFO_FLEET_SWITCH as data } from '../testdata/guestTechnicianAppInfoFleetSwitch.w5.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianAppInfoFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianAppInfoFleetSwitchFixtures.w5.js').test>[2]
>[0];

/**
 * Стартовая страница "Technician App Information" портала техника и меню 9dot кейса AA-900065-006.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через группу "Settings" открывается пункт "Technician App Information". У гостевого
 * техника стенд открывает по нему форму "Fill in to complete the registration" — она и есть стартовая
 * страница (решение заказчика 07.12.2026). Cleanup наследуется.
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
   * Находит форму, которую пункт "Technician App Information" открывает у гостевого техника.
   * @returns Локатор формы.
   */
  get appInformationForm(): Locator {
    return this.page.locator('app-create-company-account');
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
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница, которую открывает
   * пункт "Technician App Information"; группа "Settings" раскрывается кликом, если она свёрнута.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.settingsButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.settingsButton, 'aria-expanded')) !== 'true')
      await this.click(this.settingsButton);
    await this.click(this.appInformationLink);
    await this.checkUrl(this.page, data.appInformationUrl);
    await this.appInformationForm.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-006: на стартовой странице "Technician App Information" (гостевой аккаунт техника)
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
