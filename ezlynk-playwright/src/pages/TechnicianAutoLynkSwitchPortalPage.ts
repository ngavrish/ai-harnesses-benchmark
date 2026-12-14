import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_AUTO_LYNK_SWITCH_PORTAL as data } from '../testdata/technicianAutoLynkSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianCustomersSwitchPortalPage } from './TechnicianCustomersSwitchPortalPage.js';

type TechnicianAutoLynkSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianAutoLynkSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Auto Lynk" портала техника кейса AA-900064-004.
 * Preconditions те же, что в AA-900064-001: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers".
 */
export class TechnicianAutoLynkSwitchPortalPage extends TechnicianCustomersSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-004-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит пункт "Auto Lynk" боковой навигации портала техника.
   * @returns Локатор ссылки.
   */
  get autoLynkLink(): Locator {
    // У нового техника в DOM есть скрытая копия ссылок из AngularJS-панели: берётся видимая.
    return this.page.locator(`a.sidebar-item[href="${data.routes.autoLynk}"]:visible`).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianAutoLynkSwitchPortalPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Сценарий AA-900064-004: шаг 1 открывает "Auto Lynk" ссылкой навигации портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoLynkSwitchPortalButton({
    technicianAutoLynkSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianAutoLynkSwitchPortalFixtures): Promise<void> {
    // Шаг 1: "Auto Lynk" в навигации портала техника.
    await portal.click(portal.autoLynkLink);
    await portal.waitForRoute(data.routes.autoLynk);
    await portal.checkUrl(portal.page, data.autoLynkUrl);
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
