import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_LOGIN_INFO_SWITCH_PORTAL as data } from '../testdata/technicianLoginInfoSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianBalanceHistorySwitchPortalPage } from './TechnicianBalanceHistorySwitchPortalPage.js';

type TechnicianLoginInfoSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianLoginInfoSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Login Information" портала техника кейса AA-900064-010.
 * Preconditions те же, что в AA-900064-009: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers"
 * загружается полностью, подсказка "Got it!" закрывается.
 */
export class TechnicianLoginInfoSwitchPortalPage extends TechnicianBalanceHistorySwitchPortalPage {
  /** Строит адрес кейса (+aa900064-010-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит меню профиля пользователя в верхнем меню: клик открывает выпадающее меню.
   * @returns Локатор заголовка меню профиля.
   */
  get userProfileToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header').first();
  }

  /**
   * Находит пункт "Login info" выпадающего меню профиля.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.texts.loginInfo })
      .first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianLoginInfoSwitchPortalPage(page, data.readEnv('WEB_BASE_URL'));
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /** Открывает "Login Information" через навигацию портала: меню профиля в верхнем меню → "Login info". */
  async openLoginInfo(): Promise<void> {
    await this.userProfileToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.userProfileToggle);
    await this.click(this.loginInfoMenuItem);
    await this.waitForRoute(data.routes.loginInfo);
  }

  /**
   * Сценарий AA-900064-010: шаг 1 открывает "Login Information" через навигацию портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLoginInfoSwitchPortalButton({
    technicianLoginInfoSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianLoginInfoSwitchPortalFixtures): Promise<void> {
    // Шаг 1: меню профиля в верхнем меню → "Login info".
    await portal.openLoginInfo();
    await portal.checkUrl(portal.page, data.loginInfoUrl);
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
