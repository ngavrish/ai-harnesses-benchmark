import type { Locator, Page } from '@playwright/test';
import { TECHNICIAN_BALANCE_HISTORY_SWITCH_PORTAL as data } from '../testdata/technicianBalanceHistorySwitchPortal.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { TechnicianSupportedVehiclesSwitchPortalPage } from './TechnicianSupportedVehiclesSwitchPortalPage.js';

type TechnicianBalanceHistorySwitchPortalFixtures = Parameters<
  Parameters<typeof import('../testdata/technicianBalanceHistorySwitchPortalFixtures.js').test>[2]
>[0];

/**
 * Страница "Balance History" портала техника кейса AA-900064-009.
 * Preconditions те же, что в AA-900064-008: логин кейса регистрируется, подтверждается и становится
 * техником в отдельном контексте, затем техник входит в контексте теста — стартовая страница "Customers"
 * загружается полностью, подсказка "Got it!" закрывается.
 */
export class TechnicianBalanceHistorySwitchPortalPage extends TechnicianSupportedVehiclesSwitchPortalPage {
  /** Строит адрес кейса (+aa900064-009-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /** Значения формы "Fill in to complete the registration" кейса. */
  protected override readonly technicianFormData = data.form;

  /**
   * Находит баланс компании в верхнем меню: клик открывает выпадающее меню баланса.
   * @returns Локатор баланса.
   */
  get balanceToggle(): Locator {
    return this.page.locator(`[title^="${data.texts.balanceTitlePrefix}"]`).first();
  }

  /**
   * Находит пункт "Balance history" выпадающего меню баланса.
   * @returns Локатор пункта меню.
   */
  get balanceHistoryMenuItem(): Locator {
    return this.page.locator('li a:visible').filter({ hasText: data.texts.balanceHistory }).first();
  }

  /**
   * Создаёт страницу отдельного контекста того же класса: на ней техник проходит регистрацию.
   * @param page Страница отдельного контекста браузера.
   * @returns Страница регистрации логина.
   */
  protected override createRegistrant(page: Page): GuestTechnicianRegistrationPage {
    const registrant = new TechnicianBalanceHistorySwitchPortalPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /** Открывает "Balance History" через навигацию портала: баланс в верхнем меню → "Balance history". */
  async openBalanceHistory(): Promise<void> {
    await this.balanceToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.balanceToggle);
    await this.click(this.balanceHistoryMenuItem);
    await this.waitForRoute(data.routes.balanceReport);
  }

  /**
   * Сценарий AA-900064-009: шаг 1 открывает "Balance History" через навигацию портала техника,
   * проверка 1.1 — в верхнем меню страницы отображается кнопка 9dot.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBalanceHistorySwitchPortalButton({
    technicianBalanceHistorySwitchPortalPage: portal,
    expectedResult,
  }: TechnicianBalanceHistorySwitchPortalFixtures): Promise<void> {
    // Шаг 1: баланс в верхнем меню → "Balance history".
    await portal.openBalanceHistory();
    await portal.checkUrl(portal.page, data.balanceHistoryUrl);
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
