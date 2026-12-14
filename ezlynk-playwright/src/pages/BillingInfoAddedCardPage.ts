import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_ADD_CARD } from '../testdata/billingInfoAddCard.js';
import { BILLING_INFO_ADDED_CARD as data } from '../testdata/billingInfoAddedCard.js';
import { BillingInfoAddCardErrorsPage } from './BillingInfoAddCardErrorsPage.js';

/** Попытки добавить карту, если окно "ADD NEW CARD" не закрылось после "Add". */
const CARD_SUBMIT_ATTEMPTS = 2;

type BillingInfoAddedCardFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoAddedCardFixtures.js').test>[2]
>[0];

/**
 * Привязка карты в окне "ADD NEW CARD", карта в блоке "Active card", её меню и удаление.
 * Вход, "Billing Info", окна "CONFIRMATION"/"ADD NEW CARD" и кнопка "Add" наследуются
 * от BillingInfoAddCardErrorsPage.
 */
export class BillingInfoAddedCardPage extends BillingInfoAddCardErrorsPage {
  /** Тест нажимал "Add": Cleanup должен удалить привязанную карту. */
  private cardSubmitted = false;

  /**
   * Находит поле ввода внутри фрейма платёжного модуля окна "ADD NEW CARD".
   * @param index Номер фрейма: 0 — номер карты, 1 — срок действия, 2 — код безопасности.
   * @param name Атрибут name поля внутри фрейма.
   * @returns Локатор поля.
   */
  findStripeInput(index: number, name: string): Locator {
    return this.addCardModal
      .frameLocator(`iframe[name^="__privateStripeFrame"] >> nth=${index}`)
      .locator(`input[name="${name}"]`);
  }

  /**
   * Находит поле "Cardholder's name" окна "ADD NEW CARD".
   * @returns Локатор поля.
   */
  get holderNameInput(): Locator {
    return this.addCardModal.locator('input[name="holderName"]');
  }

  /**
   * Находит метку привязанной карты (бренд и последние цифры) в блоке "Active card".
   * @returns Локатор метки.
   */
  get activeCardName(): Locator {
    return this.billingBlock.locator('.card-info .card-name');
  }

  /**
   * Находит кнопку меню (три точки) привязанной карты.
   * @returns Локатор кнопки.
   */
  get cardMenuButton(): Locator {
    return this.billingBlock.locator(
      'app-user-billing-info-context-menu app-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит пункты открытого меню карты.
   * @returns Локатор подписей пунктов.
   */
  get cardMenuItems(): Locator {
    return this.billingBlock.locator(
      'app-user-billing-info-context-menu app-context-menu-item .title',
    );
  }

  /**
   * Находит пункт "Delete card" меню карты.
   * @returns Локатор пункта.
   */
  get deleteCardMenuItem(): Locator {
    return this.cardMenuItems.filter({
      hasText: new RegExp(`^\\s*${data.deleteMenuItem}\\s*$`),
    });
  }

  /**
   * Находит окно "DELETE THIS CARD?".
   * @returns Локатор окна.
   */
  get deleteCardModal(): Locator {
    return this.page.locator('app-delete-modal app-modal-responsive');
  }

  /**
   * Находит кнопку "Delete" окна "DELETE THIS CARD?".
   * @returns Локатор кнопки.
   */
  get deleteCardButton(): Locator {
    return this.deleteCardModal.locator('app-button').filter({
      hasText: new RegExp(`^\\s*${data.deleteButton}\\s*$`),
    });
  }

  /**
   * Шаг 1: заполняет форму "ADD NEW CARD" данными тестовой карты.
   */
  async fillTestCard(): Promise<void> {
    const { card } = data;
    await this.fill(this.findStripeInput(0, 'cardnumber'), card.number);
    await this.fill(this.findStripeInput(1, 'exp-date'), card.expiry);
    await this.fill(this.findStripeInput(2, 'cvc'), card.cvc);
    await this.fill(this.holderNameInput, data.holderName);
  }

  /**
   * Шаг 2: нажимает "Add" и ждёт закрытия окна "ADD NEW CARD".
   */
  async submitCard(): Promise<void> {
    this.cardSubmitted = true;
    for (let attempt = 1; ; attempt += 1) {
      await this.click(this.addButton);
      const closed =
        await test.step(`Дождаться закрытия окна [окно=${BILLING_INFO_ADD_CARD.addCardModalTitle}, попытка=${attempt}]`, () =>
          this.addCardModal
            .waitFor({ state: 'detached', timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs })
            .then(
              () => true,
              () => false,
            ));
      if (closed) return;
      if (attempt >= CARD_SUBMIT_ATTEMPTS)
        throw new Error(`Окно ${BILLING_INFO_ADD_CARD.addCardModalTitle} не закрылось после "Add"`);
      // Stripe иногда показывает проверку hCaptcha и не создаёт карту: окно открывается и заполняется заново.
      await this.closeAddCardModal();
      await this.confirmAddNewCard();
      await this.waitFor(this.addButton);
      await this.fillTestCard();
    }
  }

  /**
   * Открывает меню привязанной карты, если оно ещё не открыто.
   */
  async openCardMenu(): Promise<void> {
    if (await this.deleteCardMenuItem.isVisible()) return;
    await this.click(this.cardMenuButton);
    await this.waitFor(this.deleteCardMenuItem);
  }

  /**
   * Читает подписи пунктов открытого меню карты.
   * @returns Подписи пунктов в порядке отображения.
   */
  async readCardMenuItems(): Promise<string[]> {
    return test.step(`Прочитать пункты меню карты [блок=${'Active card'}]`, async () =>
      (await this.cardMenuItems.allInnerTexts()).map((item) => item.trim()));
  }

  /**
   * Cleanup: удаляет карту, привязанную тестом ("Delete card" → пароль → "Confirm" → "Delete"),
   * и ждёт "None". Если "Add" не нажимали, только закрывает окно "ADD NEW CARD".
   */
  async removeAddedCard(): Promise<void> {
    await this.closeAddCardModal();
    if (!this.cardSubmitted) return;
    await this.waitFor(this.activeCardName.or(this.cardMessage.filter({ hasText: /None/ })));
    if (!(await this.activeCardName.isVisible())) return;
    await this.openCardMenu();
    await this.click(this.deleteCardMenuItem);
    await this.fill(this.confirmationPasswordInput, BILLING_INFO_ADD_CARD.testPassword, {
      sensitive: true,
    });
    await this.click(this.confirmButton);
    await this.click(this.deleteCardButton);
    await test.step(`Дождаться удаления карты [окно=${data.deleteModalTitle}]`, async () => {
      await this.deleteCardModal.waitFor({
        state: 'detached',
        timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs,
      });
    });
    await this.waitFor(this.cardMessage.filter({ hasText: /^\s*None\s*$/ }));
  }

  /**
   * Сценарий AA-901040-001: после "Add" с валидной картой в блоке "Active card" видна карта
   * (бренд и последние четыре цифры), в меню карты есть "Update card" и "Delete card".
   * @param fixtures Открытое окно "ADD NEW CARD" и текст ожидаемого результата.
   */
  static async checkAddedCardShown({
    billingInfoAddedCardPage: page,
    expectedResult,
  }: BillingInfoAddedCardFixtures): Promise<void> {
    // Шаг 1: заполнить данные тестовой карты.
    await page.fillTestCard();
    // Шаг 2: нажать "Add".
    await page.submitCard();
    // 2.1: в "Active card" — бренд и последние четыре цифры тестовой карты.
    const cardLabel = await page.readVisibleText(page.activeCardName, 'карта в Active card');
    await page.checkEqual(
      cardLabel,
      `${data.card.brand} •••• ${data.card.lastFour}`,
      'Карта в Active card',
      data.expected.activeCard,
    );
    // 2.2: в меню карты — "Update card" и "Delete card".
    await page.openCardMenu();
    const menuItems = await page.readCardMenuItems();
    await page.checkDeepEqual(menuItems, data.menuItems, 'Пункты меню карты', expectedResult);
  }
}
