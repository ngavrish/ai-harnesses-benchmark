import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_EMPLOYEES_FLEET_SWITCH as data } from '../testdata/guestTechnicianEmployeesFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianEmployeesFleetSwitchFixtures = Parameters<
  Parameters<typeof import('../testdata/guestTechnicianEmployeesFleetSwitchFixtures.js').test>[2]
>[0];

/**
 * Страница "Employees" портала техника и меню 9dot кейса AA-900065-007.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через группу "Settings" → "Manage Employees" открывается стартовая страница кейса.
 * Cleanup наследуется.
 */
export class GuestTechnicianEmployeesFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-007-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит кнопку группы "Settings" боковой навигации портала техника.
   * @returns Локатор кнопки.
   */
  get settingsButton(): Locator {
    return this.page.getByRole('button', { name: data.settingsTexts.settings }).first();
  }

  /**
   * Находит пункт "Manage Employees" группы "Settings".
   * @returns Локатор ссылки.
   */
  get employeesLink(): Locator {
    return this.page.getByRole('link', { name: data.settingsTexts.employees, exact: true }).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней логин кейса регистрируется и подтверждается.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new GuestTechnicianEmployeesFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Employees";
   * группа "Settings" раскрывается кликом, если она свёрнута.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.settingsButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.settingsButton, 'aria-expanded')) !== 'true')
      await this.click(this.settingsButton);
    await this.click(this.employeesLink);
    await this.waitForRoute(data.employeesRoute);
    await this.checkUrl(this.page, data.employeesUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-007: на "Employees" портала техника (гостевой аккаунт техника) шаг 1 открывает
   * меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeesFleetManagerSwitch({
    guestTechnicianEmployeesFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianEmployeesFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
