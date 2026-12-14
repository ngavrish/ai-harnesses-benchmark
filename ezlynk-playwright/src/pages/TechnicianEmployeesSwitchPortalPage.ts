import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_EMPLOYEES_SWITCH_PORTAL as data } from '../testdata/technicianEmployeesSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianCustomersSwitchPortalPage } from './TechnicianCustomersSwitchPortalPage.js';

type TechnicianEmployeesSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianEmployeesSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Employees" портала техника кейса AA-900064-007.
 * Preconditions те же, что в AA-900064-001: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers".
 */
export class TechnicianEmployeesSwitchPortalPage extends TechnicianCustomersSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-007-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит кнопку группы "Settings" боковой навигации портала техника.
   * @returns Локатор кнопки.
   */
  get settingsButton(): Locator {
    return this.page.getByRole('button', { name: data.texts.settings }).first();
  }

  /**
   * Находит пункт "Manage Employees" группы "Settings" — он открывает страницу "Employees".
   * @returns Локатор ссылки.
   */
  get employeesLink(): Locator {
    return this.page.getByRole('link', { name: data.texts.employees, exact: true }).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianEmployeesSwitchPortalPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Открывает "Employees" через боковую навигацию: группа "Settings" раскрывается кликом, если она
   * свёрнута (до раскрытия подменю прозрачно и клик по ссылке не срабатывает).
   */
  async openEmployees(): Promise<void> {
    await this.settingsButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    if ((await this.getAttribute(this.settingsButton, 'aria-expanded')) !== 'true')
      await this.click(this.settingsButton);
    await this.click(this.employeesLink);
    await this.waitForRoute(data.routes.employees);
  }

  /**
   * Сценарий AA-900064-007: шаг 1 открывает "Employees" через навигацию портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmployeesSwitchPortalButton({
    technicianEmployeesSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianEmployeesSwitchPortalFixtures): Promise<void> {
    // Шаг 1: Settings → "Manage Employees" в навигации портала техника.
    await portal.openEmployees();
    await portal.checkUrl(portal.page, data.employeesUrl);
    await portal.checkAttribute(
      portal.switchPortalIcon,
      'src',
      data.nineDotIcon,
      {},
      data.expected.nineDot,
    );
    await portal.checkVisibility(portal.switchPortalToggle, expectedResult);
  }
}
