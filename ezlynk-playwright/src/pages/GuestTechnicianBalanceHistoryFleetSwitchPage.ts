import type { Locator, Page } from '@playwright/test';
import { GUEST_TECHNICIAN_BALANCE_HISTORY_FLEET_SWITCH as data } from '../testdata/guestTechnicianBalanceHistoryFleetSwitch.js';
import type { GuestTechnicianRegistrationPage } from './GuestTechnicianRegistrationPage.js';
import { GuestTechnicianFleetSwitchPage } from './GuestTechnicianFleetSwitchPage.js';

type GuestTechnicianBalanceHistoryFleetSwitchFixtures = Parameters<
  Parameters<
    typeof import('../testdata/guestTechnicianBalanceHistoryFleetSwitchFixtures.js').test
  >[2]
>[0];

/**
 * Страница "Balance History" портала техника и меню 9dot кейса AA-900065-009.
 * Preconditions те же, что в AA-900065-001 (регистрация, "Access now" в FLEET MANAGER, 9dot "Technician"),
 * затем из "Customers" через баланс компании в верхнем меню → "Balance history" открывается стартовая
 * страница кейса. Cleanup наследуется.
 */
export class GuestTechnicianBalanceHistoryFleetSwitchPage extends GuestTechnicianFleetSwitchPage {
  /** Строит адрес кейса (+aa900065-009-r<повтор>[-N]-<метка прогона>). */
  protected override readonly buildCaseEmail = data.buildEmail;

  /**
   * Находит баланс компании в верхнем меню: клик открывает выпадающее меню баланса.
   * @returns Локатор баланса.
   */
  get balanceToggle(): Locator {
    return this.page.locator(`[title^="${data.balanceTexts.balanceTitlePrefix}"]`).first();
  }

  /**
   * Находит пункт "Balance history" выпадающего меню баланса.
   * @returns Локатор пункта меню.
   */
  get balanceHistoryMenuItem(): Locator {
    return this.page
      .locator('li a:visible')
      .filter({ hasText: data.balanceTexts.balanceHistory })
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
    const registrant = new GuestTechnicianBalanceHistoryFleetSwitchPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    this.technicianRegistrant = registrant;
    return registrant;
  }

  /**
   * Preconditions: гостевой аккаунт техника (как в AA-900065-001) и стартовая страница "Balance History";
   * перед навигацией дожидается загрузки списка клиентов (спиннер) и закрывает подсказку переключения порталов.
   */
  override async openGuestTechnicianPortal(): Promise<void> {
    await super.openGuestTechnicianPortal();
    await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    await this.closeSwitchAppsHint();
    await this.balanceToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
    await this.click(this.balanceToggle);
    await this.click(this.balanceHistoryMenuItem);
    await this.waitForRoute(data.balanceReportRoute);
    await this.checkUrl(this.page, data.balanceHistoryUrl);
    await this.closeSwitchAppsHint();
  }

  /**
   * Сценарий AA-900065-009: на "Balance History" портала техника (гостевой аккаунт техника) шаг 1
   * открывает меню 9dot — проверки 1.1 и 1.2; шаг 2 выбирает "Fleet Manager" — проверка 2.1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBalanceHistoryFleetManagerSwitch({
    guestTechnicianBalanceHistoryFleetSwitchPage: portal,
    expectedResult,
  }: GuestTechnicianBalanceHistoryFleetSwitchFixtures): Promise<void> {
    await portal.checkSwitchToFleetManager(expectedResult);
  }
}
