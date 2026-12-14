import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_BILLING_INFO_SWITCH_PORTAL as data } from '../testdata/technicianBillingInfoSwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianLoginInfoSwitchPortalPage } from './TechnicianLoginInfoSwitchPortalPage.js';

type TechnicianBillingInfoSwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianBillingInfoSwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Billing Info" портала техника кейса AA-900064-011.
 * Preconditions те же, что в AA-900064-010: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers"
 * загружается полностью, подсказка "Got it!" закрывается. Меню профиля унаследовано от AA-900064-010.
 */
export class TechnicianBillingInfoSwitchPortalPage extends TechnicianLoginInfoSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-011-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит пункт "Billing info" выпадающего меню профиля.
   * @returns Локатор пункта меню.
   */
  get billingInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.texts.billingInfo })
      .first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianBillingInfoSwitchPortalPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /** Открывает "Billing Info" через навигацию портала: меню профиля в верхнем меню → "Billing info". */
  async openBillingInfo(): Promise<void> {
    await this.userProfileToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.userProfileToggle);
    await this.click(this.billingInfoMenuItem);
    await this.waitForRoute(data.routes.billingInfo);
  }

  /**
   * Сценарий AA-900064-011: шаг 1 открывает "Billing Info" через навигацию портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBillingInfoSwitchPortalButton({
    technicianBillingInfoSwitchPortalPage: portal,
    expectedResult,
  }: TechnicianBillingInfoSwitchPortalFixtures): Promise<void> {
    // Шаг 1: меню профиля в верхнем меню → "Billing info".
    await portal.openBillingInfo();
    await portal.checkUrl(portal.page, data.billingInfoUrl);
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
