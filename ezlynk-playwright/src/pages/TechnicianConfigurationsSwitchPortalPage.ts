import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_CONFIGURATIONS_SWITCH_PORTAL as data } from '../testdata/technicianConfigurationsSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianCustomersSwitchPortalPage } from './TechnicianCustomersSwitchPortalPage.js';

type TechnicianConfigurationsSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianConfigurationsSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Configurations" портала техника кейса AA-900064-003.
 * Preconditions те же, что в AA-900064-001: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers".
 */
export class TechnicianConfigurationsSwitchPortalPage extends TechnicianCustomersSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-003-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит пункт "Configurations" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get configurationsLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page
      .locator(`a.sidebar-item[href="${data.routes.configurations}"]:visible`)
      .first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianConfigurationsSwitchPortalPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Сценарий AA-900064-003: шаг 1 открывает "Configurations" ссылкой навигации портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkConfigurationsSwitchPortalButton({
    technicianConfigurationsSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianConfigurationsSwitchPortalFixtures): Promise<void> {
    // Шаг 1: "Configurations" в навигации портала техника.
    await portal.click(portal.configurationsLink);
    await portal.waitForRoute(data.routes.configurations);
    await portal.checkUrl(portal.page, data.configurationsUrl);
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
