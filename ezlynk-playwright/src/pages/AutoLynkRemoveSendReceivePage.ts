import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as queueData } from '../testdata/autoLynkPurchase.js';
import { AUTO_LYNK_REMOVE_SEND_RECEIVE as data } from '../testdata/autoLynkRemoveSendReceive.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkRemoveSendReceiveFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkRemoveSendReceiveFixtures.js').test>[2]
>[0];

/** Вкладка "QUEUE" техника: покупка записи "Send & Receive" и её удаление с возвратом токенов. */
export class AutoLynkRemoveSendReceivePage extends AutoLynkPurchasePage {
  /** Баланс токенов после покупки записи (баланс до удаления). */
  private balanceBeforeRemoval = 0;

  /**
   * Связывает страницу кейса с браузерной страницей техника и VIN кейса AA-900912-001.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста для отдельного контекста администратора.
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser, data.vin);
  }

  /**
   * Находит строку записи с VIN кейса и планом "Send & Receive".
   * @returns Локатор строки списка.
   */
  get sendReceiveRow(): Locator {
    return this.vinRow.filter({
      has: this.page.locator(`img[title="${data.planIconTitle}"]`),
    });
  }

  /**
   * Находит открытый дропдаун 3dot строки записи.
   * @returns Локатор открытого меню.
   */
  get openRowMenu(): Locator {
    return this.sendReceiveRow.locator('app-context-menu.open');
  }

  /**
   * Находит модальное окно "CONFIRM REMOVAL".
   * @returns Локатор окна подтверждения удаления.
   */
  get removalModal(): Locator {
    return this.page.locator('app-delete-modal app-modal-responsive');
  }

  /**
   * Покупает через визард "Add lynk" запись с VIN кейса и планом "Send & Receive" ("Permanent lynk")
   * за 10 токенов: окно "CONFIRMATION" должно показать "Total" 10.
   */
  async submitSendReceiveLynk(): Promise<void> {
    await this.click(this.addLynkButton);
    const vehicleStep = this.locateWizardStep('vehicle-type-step');
    await this.click(vehicleStep.locator('.vehicle-type').filter({ hasText: data.vehicleType }));
    await this.waitFor(
      vehicleStep.locator('.vehicle-type-active').filter({ hasText: data.vehicleType }),
    );
    await this.click(this.locateWizardButton('Next'));
    const planColumn = this.locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: this.page.locator('.lynk-header__title', { hasText: data.plan }) })
      .filter({ has: this.page.locator('.lynk-header__subtitle', { hasText: data.planSubtitle }) });
    await this.click(planColumn.getByText('Select', { exact: true }));
    const itemStep = this.locateWizardStep('queue-item-step');
    const typeDropdown = itemStep.locator('app-dropdown.queue-item-step__dropdown');
    await this.click(typeDropdown);
    await this.click(
      typeDropdown.locator('app-dropdown-item').filter({ hasText: queueData.queueItemType }),
    );
    const vinInput = itemStep.locator('app-multiple-vin-inputs .tagify__input');
    await this.fill(vinInput, this.vin);
    await this.press(vinInput, 'Enter');
    await this.waitFor(itemStep.locator(`tag[value="${this.vin}"]`));
    await this.click(this.locateWizardButton('Next'));
    await this.waitFor(this.locateWizardStep('auto-share-step'));
    await this.click(this.locateWizardButton('Next'));
    await this.waitFor(this.locateWizardStep('notes-step'));
    await this.click(this.locateWizardButton('Next'));
    await this.waitFor(
      this.locateSummaryRow(
        queueData.summaryRows.total,
        new RegExp(`^\\s*${data.priceTokens}\\s*$`),
      ),
    );
    const purchased = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === queueData.api.purchase &&
        response.ok(),
    );
    await this.click(this.locateWizardButton('Submit'));
    await purchased;
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Выполняет Preconditions: вход, QUEUE без VIN, покупка записи "Send & Receive", запись баланса.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.submitSendReceiveLynk();
    await this.openQueue();
    await this.waitFor(this.sendReceiveRow);
    this.balanceBeforeRemoval = await this.readBalance();
  }

  /**
   * Сценарий AA-900912-001: 3dot → "Remove from the queue" → "Remove" удаляет запись и возвращает
   * списанные за неё 10 токенов (F.56).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSendReceiveRemoval({
    autoLynkRemoveSendReceivePage: page,
    expectedResult,
  }: AutoLynkRemoveSendReceiveFixtures): Promise<void> {
    // Шаг 1: 3dot строки записи.
    await page.click(page.sendReceiveRow.locator('app-context-menu'));
    const removeOption = page.openRowMenu
      .locator('app-context-menu-item')
      .filter({ hasText: data.removeOption });
    await page.checkVisibility(removeOption, data.expected.dropdownShown);
    // Шаг 2: "Remove from the queue".
    await page.click(removeOption);
    await page.checkText(
      page.removalModal.locator('app-modal-title .title'),
      data.removeModalTitle,
      data.expected.modalShown,
    );
    await page.checkText(
      page.removalModal.locator('.messageBottom'),
      data.removeWarning,
      data.expected.modalShown,
    );
    // Шаг 3: "Remove".
    const removed = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === `${queueData.api.purchase}/${data.vin}`,
    );
    await page.click(page.removalModal.getByText('Remove', { exact: true }));
    const response = await removed;
    await page.checkEqual(
      response.ok(),
      true,
      `DELETE ${queueData.api.purchase}/${data.vin} успешен`,
      data.expected.recordRemoved,
    );
    await page.checkElementCount(page.vinRow, 0, data.expected.recordRemoved);
    const expectedBalance = page.balanceBeforeRemoval + data.priceTokens;
    await page.checkAttribute(
      page.loadedBalance,
      'title',
      new RegExp(`^Your company balance is ${expectedBalance}\\.`),
      {},
      expectedResult,
    );
  }
}
