import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_NO_CARD as data } from '../testdata/billingInfoNoCard.w6.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type BillingInfoNoCardFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoNoCardFixtures.w6.js').test>[2]
>[0];

/**
 * Страница "Billing Info" техника: блок "Active card" и кнопка "Add new card".
 * Вход техником A и ожидание "Customers" наследуются от SupportedVehiclesPage.
 */
export class BillingInfoNoCardPage extends SupportedVehiclesPage {
  /**
   * Находит кнопку меню пользователя (email) в правом верхнем углу.
   * @returns Локатор кнопки меню пользователя.
   */
  get userMenuButton(): Locator {
    return this.page.locator('app-user-profile-dropdown .header');
  }

  /**
   * Находит пункт "Billing info" меню пользователя.
   * @returns Локатор пункта меню.
   */
  get billingInfoMenuItem(): Locator {
    return this.page.locator('li.menu-list-item a').filter({
      hasText: new RegExp(`^\\s*${data.menuItem}\\s*$`),
    });
  }

  /**
   * Находит заголовок страницы в верхней панели.
   * @returns Локатор заголовка.
   */
  get pageTitle(): Locator {
    return this.page.locator('app-container.top-bar-container .top-bar-container__title');
  }

  /**
   * Находит блок "Active card" страницы "Billing Info".
   * @returns Локатор блока карты.
   */
  get billingBlock(): Locator {
    return this.page.locator('app-container.billing-info-container');
  }

  /**
   * Находит подпись блока "Active card".
   * @returns Локатор подписи.
   */
  get activeCardLabel(): Locator {
    return this.billingBlock.locator('.active-card');
  }

  /**
   * Находит сообщение о привязанной карте в блоке "Active card".
   * @returns Локатор сообщения.
   */
  get cardMessage(): Locator {
    return this.billingBlock.locator('.card-info .card-info_message');
  }

  /**
   * Находит кнопку "Add new card" блока "Active card".
   * @returns Локатор кнопки.
   */
  get addCardButton(): Locator {
    return this.billingBlock.locator('.card-actions__link').filter({
      hasText: new RegExp(`^\\s*${data.addCardButton}\\s*$`),
    });
  }

  /**
   * Шаг 1: выбирает "Billing info" в меню пользователя и ждёт адрес страницы.
   */
  async openBillingInfo(): Promise<void> {
    await this.click(this.userMenuButton);
    await this.click(this.billingInfoMenuItem);
    await test.step(`Дождаться страницы Billing Info [путь=${data.route}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.route}$`), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Сценарий AA-901036-001: "Billing info" в меню пользователя открывает "Billing Info",
   * где в блоке "Active card" указано "None" и есть кнопка "Add new card".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNoCardShown({
    billingInfoNoCardPage: page,
    expectedResult,
  }: BillingInfoNoCardFixtures): Promise<void> {
    // Шаг 1: меню пользователя → "Billing info".
    await page.openBillingInfo();
    // 1.1: страница "Billing Info".
    const title = await page.readVisibleText(page.pageTitle, 'заголовок страницы');
    await page.checkEqual(
      title,
      data.pageTitle,
      'Заголовок страницы',
      data.expected.billingInfoPage,
    );
    // 1.2: "Active card" — "None" и кнопка "Add new card".
    await page.checkText(
      page.activeCardLabel,
      new RegExp(`^\\s*${data.activeCardLabel}\\s*$`),
      data.expected.activeCardBlock,
    );
    await page.checkText(
      page.cardMessage,
      new RegExp(`^\\s*${data.noCardText}\\s*$`),
      data.expected.activeCardBlock,
    );
    await page.checkVisibility(page.addCardButton, expectedResult);
  }
}
