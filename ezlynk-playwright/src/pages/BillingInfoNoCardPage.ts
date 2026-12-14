import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_ADD_CARD as cardData } from '../testdata/billingInfoAddCard.js';
import { BILLING_INFO_NO_CARD as data } from '../testdata/billingInfoNoCard.js';
import { SUPPORTED_VEHICLES as portal } from '../testdata/supportedVehicles.js';
import { SupportedVehiclesPage } from './SupportedVehiclesPage.js';

type BillingInfoNoCardFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoNoCardFixtures.js').test>[2]
>[0];

/**
 * Страница "Billing Info" техника: блок "Active card" и кнопка "Add new card".
 * Вход техником A и ожидание "Customers" наследуются от SupportedVehiclesPage.
 */
export class BillingInfoNoCardPage extends SupportedVehiclesPage {
  /**
   * Учётная запись входа: техник B. У компании техника A кейс AA-901021-001 держит активную подписку
   * Drivewyze, а при активной подписке стенд не даёт удалить карту ("BANK CARD INFO REQUIRED").
   */
  protected override readonly loginAccount = 'TECH_B' as const;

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
   * Preconditions: открывает "Billing Info" и удаляет карту, оставшуюся от другого прогона или
   * параллельной генерации кейсов на том же стенде ("Delete card" → пароль → "Confirm" → "Delete"),
   * чтобы в блоке "Active card" было "None".
   */
  async removeLeftoverCard(): Promise<void> {
    await this.openBillingInfo();
    const cardName = this.billingBlock.locator('.card-info .card-name');
    const noCard = this.cardMessage.filter({ hasText: /^\s*None\s*$/ });
    await this.waitFor(cardName.or(noCard));
    if (!(await cardName.isVisible())) return;
    const menu = this.billingBlock.locator('app-user-billing-info-context-menu');
    await this.click(menu.locator('app-context-menu .dropdown-icon'));
    await this.click(
      menu.locator('app-context-menu-item .title').filter({ hasText: /^\s*Delete card\s*$/ }),
    );
    const confirmation = this.page.locator('app-password-confirmation-modal app-modal-responsive');
    await this.fill(confirmation.locator('input[name="password"]'), cardData.testPassword, {
      sensitive: true,
    });
    await this.click(confirmation.locator('app-button').filter({ hasText: /^\s*Confirm\s*$/ }));
    const deleteModal = this.page.locator('app-delete-modal app-modal-responsive');
    await this.click(deleteModal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }));
    await test.step(`Дождаться удаления оставшейся карты [окно=${'DELETE THIS CARD?'}]`, async () => {
      await deleteModal.waitFor({ state: 'detached', timeout: cardData.modalTimeoutMs });
    });
    await this.waitFor(noCard);
  }

  /**
   * Возвращает техника на стартовую страницу "Customers" после подготовки "Billing Info".
   */
  async openCustomers(): Promise<void> {
    await test.step(`Открыть стартовую страницу [путь=${portal.routes.customers}]`, async () => {
      await this.page.goto(new URL(portal.routes.customers, this.page.url()).href, {
        timeout: portal.loginTimeoutMs,
      });
    });
    await this.waitFor(this.userMenuButton);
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
