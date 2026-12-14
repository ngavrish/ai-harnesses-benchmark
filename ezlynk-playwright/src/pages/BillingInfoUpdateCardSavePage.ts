import { test, type Locator, type Response } from '@playwright/test';
import { BILLING_INFO_ADD_CARD } from '../testdata/billingInfoAddCard.js';
import { BILLING_INFO_ADDED_CARD } from '../testdata/billingInfoAddedCard.js';
import { BILLING_INFO_UPDATE_CARD } from '../testdata/billingInfoUpdateCard.js';
import { BILLING_INFO_UPDATE_CARD_SAVE as data } from '../testdata/billingInfoUpdateCardSave.js';
import { BillingInfoUpdateCardPage } from './BillingInfoUpdateCardPage.js';

type BillingInfoUpdateCardSaveFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoUpdateCardSaveFixtures.js').test>[2]
>[0];

/**
 * Замена привязанной карты в окне "UPDATE CARD" страницы "Billing Info".
 * Вход, привязка карты, открытие "UPDATE CARD" и удаление карты наследуются
 * от BillingInfoUpdateCardPage.
 */
export class BillingInfoUpdateCardSavePage extends BillingInfoUpdateCardPage {
  /**
   * Находит поле ввода внутри фрейма платёжного модуля окна "UPDATE CARD".
   * @param index Номер фрейма: 0 — номер карты, 1 — срок действия, 2 — код безопасности.
   * @param name Атрибут name поля внутри фрейма.
   * @returns Локатор поля.
   */
  findUpdateStripeInput(index: number, name: string): Locator {
    return this.updateCardModal
      .frameLocator(`iframe[name^="__privateStripeFrame"] >> nth=${index}`)
      .locator(`input[name="${name}"]`);
  }

  /**
   * Находит поле "Cardholder's name" окна "UPDATE CARD".
   * @returns Локатор поля.
   */
  get updateHolderNameInput(): Locator {
    return this.updateCardModal.locator('input[name="holderName"]');
  }

  /**
   * Находит кнопку "Save" окна "UPDATE CARD".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.updateCardModal.locator('app-button').filter({
      hasText: new RegExp(`^\\s*${data.saveButton}\\s*$`),
    });
  }

  /**
   * Preconditions: вход техником A, "Billing Info", привязка первой тестовой карты
   * ("Add new card" → пароль → "Confirm" → данные карты → "Add").
   */
  override async addCaseCard(): Promise<void> {
    await this.openAddCardModal();
    const { card } = BILLING_INFO_ADDED_CARD;
    await this.fill(this.findStripeInput(0, 'cardnumber'), card.number);
    await this.fill(this.findStripeInput(1, 'exp-date'), card.expiry);
    await this.fill(this.findStripeInput(2, 'cvc'), card.cvc);
    await this.fill(this.holderNameInput, data.firstHolderName);
    await this.submitCard();
    await this.waitFor(this.activeCardName);
  }

  /**
   * Preconditions: карта для кейса привязана, открыто окно "UPDATE CARD"
   * ("Update card" в меню карты → пароль → "Confirm").
   */
  async openUpdateCardModal(): Promise<void> {
    await this.addCaseCard();
    await this.confirmUpdateCard();
    await this.waitFor(this.updateHolderNameInput);
  }

  /**
   * Шаг 1: заполняет окно "UPDATE CARD" данными второй тестовой карты.
   */
  async fillSecondCard(): Promise<void> {
    const card = data.secondCard;
    await this.fill(this.findUpdateStripeInput(0, 'cardnumber'), card.number);
    await this.fill(this.findUpdateStripeInput(1, 'exp-date'), card.expiry);
    await this.fill(this.findUpdateStripeInput(2, 'cvc'), card.cvc);
    await this.fill(this.updateHolderNameInput, data.secondHolderName);
  }

  /**
   * Шаг 2: нажимает "Save", ждёт перечитывания привязанной карты и закрытия окна "UPDATE CARD".
   */
  async saveCard(): Promise<void> {
    const previousLabel = await this.readVisibleText(this.activeCardName, 'карта до сохранения');
    const reloaded = this.waitForResponse(
      this.page,
      (response: Response) =>
        response.request().method() === 'GET' &&
        data.paymentMethodPath.test(new URL(response.url()).pathname),
    );
    await this.click(this.saveButton);
    await test.step(`Дождаться закрытия окна [окно=${BILLING_INFO_UPDATE_CARD.updateCardModalTitle}]`, async () => {
      await this.updateCardModal.waitFor({
        state: 'detached',
        timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs,
      });
    });
    await reloaded;
    await test.step(`Дождаться обновления блока [блок=${'Active card'}]`, async () => {
      await this.activeCardName
        .filter({ hasNotText: previousLabel })
        .waitFor({ timeout: BILLING_INFO_ADD_CARD.modalTimeoutMs });
    });
  }

  /**
   * Сценарий AA-901042-001: после "Save" со второй тестовой картой в блоке "Active card"
   * отображается новая карта (бренд и последние четыре цифры второй карты).
   * @param fixtures Открытое окно "UPDATE CARD" и текст ожидаемого результата.
   */
  static async checkNewCardShown({
    billingInfoUpdateCardSavePage: page,
    expectedResult,
  }: BillingInfoUpdateCardSaveFixtures): Promise<void> {
    // Шаг 1: заполнить данные второй тестовой карты.
    await page.fillSecondCard();
    // Шаг 2: нажать "Save".
    await page.saveCard();
    // 2.1: в "Active card" — новая карта.
    const cardLabel = await page.readVisibleText(page.activeCardName, 'карта в Active card');
    await page.checkEqual(
      cardLabel,
      `${data.secondCard.brand} •••• ${data.secondCard.lastFour}`,
      'Карта в Active card',
      expectedResult,
    );
  }
}
