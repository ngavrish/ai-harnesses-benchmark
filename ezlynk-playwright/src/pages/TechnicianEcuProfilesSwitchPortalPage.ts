import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_ECU_PROFILES_SWITCH_PORTAL as data } from '../testdata/technicianEcuProfilesSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianCustomersSwitchPortalPage } from './TechnicianCustomersSwitchPortalPage.js';

type TechnicianEcuProfilesSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianEcuProfilesSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "ECU Profiles" портала техника кейса AA-900064-002.
 * Preconditions те же, что в AA-900064-001: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers".
 */
export class TechnicianEcuProfilesSwitchPortalPage extends TechnicianCustomersSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-002-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит пункт "ECU Profiles" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get ecuProfilesLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page.locator(`a.sidebar-item[href="${data.routes.ecuProfiles}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianEcuProfilesSwitchPortalPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Сценарий AA-900064-002: шаг 1 открывает "ECU Profiles" ссылкой навигации портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEcuProfilesSwitchPortalButton({
    technicianEcuProfilesSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianEcuProfilesSwitchPortalFixtures): Promise<void> {
    // Шаг 1: "ECU Profiles" в навигации портала техника.
    await portal.click(portal.ecuProfilesLink);
    await portal.waitForRoute(data.routes.ecuProfiles);
    await portal.checkUrl(portal.page, data.ecuProfilesUrl);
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
