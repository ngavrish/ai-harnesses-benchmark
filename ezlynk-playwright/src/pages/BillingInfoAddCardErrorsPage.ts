import { test, type Locator } from '@playwright/test';
import { BILLING_INFO_ADD_CARD_ERRORS as data } from '../testdata/billingInfoAddCardErrors.js';
import { BillingInfoAddCardPage } from './BillingInfoAddCardPage.js';

type BillingInfoAddCardErrorsFixtures = Parameters<
  Parameters<typeof import('../testdata/billingInfoAddCardErrorsFixtures.js').test>[2]
>[0];

/** Состояние поля формы "ADD NEW CARD": подпись, видимость значка ошибки и текст ошибки. */
type CardFieldState = { label: string; errorShown: boolean; message: string };

/**
 * Форма окна "ADD NEW CARD": поля карты, кнопка "Add" и ошибки полей.
 * Вход, "Billing Info", окно "CONFIRMATION" и закрытие окна наследуются от BillingInfoAddCardPage.
 */
export class BillingInfoAddCardErrorsPage extends BillingInfoAddCardPage {
  /**
   * Находит строки полей формы карты (подпись + поле).
   * @returns Локатор строк полей.
   */
  get cardFields(): Locator {
    return this.addCardModal.locator('app-payment-card app-pair');
  }

  /**
   * Находит значки ошибок полей формы карты.
   * @returns Локатор значков ошибок.
   */
  get fieldErrorIcons(): Locator {
    return this.cardFields.locator('app-field-error-handler app-tip-icon');
  }

  /**
   * Находит кнопку "Add" окна "ADD NEW CARD".
   * @returns Локатор кнопки.
   */
  get addButton(): Locator {
    return this.addCardModal.locator('app-modal-footer app-button').filter({
      hasText: new RegExp(`^\\s*${data.addButton}\\s*$`),
    });
  }

  /**
   * Preconditions: вход техником A, "Billing Info" без карты, открыто окно "ADD NEW CARD".
   */
  async openAddCardModal(): Promise<void> {
    await this.prepareBillingInfo();
    await this.confirmAddNewCard();
    await this.waitFor(this.addButton);
  }

  /**
   * Читает подпись, видимость значка ошибки и текст ошибки каждого поля формы.
   * @returns Состояние полей в порядке отображения.
   */
  async readCardFieldStates(): Promise<CardFieldState[]> {
    return test.step(`Прочитать ошибки полей формы [окно=${'ADD NEW CARD'}]`, async () =>
      this.cardFields.evaluateAll((rows) =>
        rows.map((row) => {
          const label = row.querySelector('app-pair-key span');
          const icon = row.querySelector('app-field-error-handler app-tip-icon');
          const message = row.querySelector('app-field-error-handler app-tip-content');
          return {
            label: (label?.firstChild?.textContent ?? '').trim(),
            errorShown: icon instanceof HTMLElement && icon.checkVisibility(),
            message: (message?.textContent ?? '').trim(),
          };
        }),
      ));
  }

  /**
   * Сценарий AA-901039-001: "Add" в пустой форме "ADD NEW CARD" показывает ошибки во всех полях.
   * @param fixtures Открытое окно "ADD NEW CARD" и текст ожидаемого результата.
   */
  static async checkEmptyFormErrors({
    billingInfoAddCardErrorsPage: page,
    expectedResult,
  }: BillingInfoAddCardErrorsFixtures): Promise<void> {
    // Шаг 1: не заполняя поля, нажать "Add".
    await page.click(page.addButton);
    // 1.1: ошибки отображаются в каждом поле.
    await page.checkElementCount(page.fieldErrorIcons, data.fieldLabels.length, expectedResult);
    const fields = await page.readCardFieldStates();
    const allLabels = fields.map((field) => field.label);
    await page.checkDeepEqual(allLabels, data.fieldLabels, 'Поля формы', expectedResult);
    const labelsWithError = fields
      .filter((field) => field.errorShown && field.message.length > 0)
      .map((field) => field.label);
    await page.checkDeepEqual(labelsWithError, allLabels, 'Поля с ошибкой', expectedResult);
  }
}
