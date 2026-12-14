import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as queueData } from '../testdata/autoLynkPurchase.js';
import { AUTO_LYNK_SINGLE_VIN_CONFIRMATION as data } from '../testdata/autoLynkSingleVinConfirmation.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkSingleVinConfirmationFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkSingleVinConfirmationFixtures.js').test>[2]
>[0];

/** Визард "Add lynk" техника A: один VIN с планом "Receive Only" до окна "5. CONFIRMATION" без покупки. */
export class AutoLynkSingleVinConfirmationPage extends AutoLynkPurchasePage {
  /**
   * Связывает страницу кейса с браузерной страницей техника и VIN кейса AA-900904-001.
   * @param page Браузерная страница теста.
   * @param browser Браузер теста (нужен базовой странице QUEUE).
   */
  constructor(page: Page, browser: Browser) {
    super(page, browser, data.vin);
  }

  /**
   * Находит кнопку закрытия (крестик) открытого шага визарда "Add lynk".
   * @returns Локатор крестика активного шага.
   */
  get wizardCloseButton(): Locator {
    return this.wizardStep.locator('app-modal-close-button');
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "QUEUE" без VIN кейса.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.removeQueuedVin();
  }

  /**
   * Выполняет Cleanup: закрывает визард без покупки и убирает VIN кейса из "QUEUE", если он там появился.
   */
  override async cleanUpCase(): Promise<void> {
    if ((await this.wizardStep.count()) > 0) {
      await this.click(this.wizardCloseButton);
      await this.checkElementCount(this.wizardStep, 0);
    }
    await this.openQueue();
    await this.removeQueuedVin();
  }

  /**
   * Сценарий AA-900904-001: визард "Add lynk" с одним VIN доходит до окна подтверждения с ценой,
   * "Submit" не нажимается, запрос покупки не отправляется.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSingleVinConfirmation({
    autoLynkSingleVinConfirmationPage: page,
    expectedResult,
  }: AutoLynkSingleVinConfirmationFixtures): Promise<void> {
    page.trackRequests(page.page, data.purchaseRequest);
    // Шаг 1: "Add lynk".
    await page.click(page.addLynkButton);
    const vehicleStep = page.locateWizardStep('vehicle-type-step');
    await page.checkText(
      vehicleStep.locator('app-modal-title .title'),
      data.vehicleTypeTitle,
      data.expected.wizardOpened,
    );
    // Шаги 2–3: первый тип машины, "Next".
    const firstVehicleType = vehicleStep.locator('.vehicle-type').first();
    await page.click(firstVehicleType);
    await page.checkClass(firstVehicleType, /vehicle-type-active/);
    await page.click(page.locateWizardButton('Next'));
    // Шаг 4: "Select" у плана "Receive Only".
    const planColumn = page
      .locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: page.page.locator('.lynk-header__title', { hasText: data.plan }) });
    await page.click(planColumn.getByText('Select', { exact: true }));
    // Шаги 5–7: "VIN", ввод VIN, "Next".
    const itemStep = page.locateWizardStep('queue-item-step');
    const typeDropdown = itemStep.locator('app-dropdown.queue-item-step__dropdown');
    await page.click(typeDropdown);
    await page.click(
      typeDropdown.locator('app-dropdown-item').filter({ hasText: queueData.queueItemType }),
    );
    const vinInput = itemStep.locator('app-multiple-vin-inputs .tagify__input');
    await page.fill(vinInput, data.vin);
    await page.press(vinInput, 'Enter');
    await page.waitFor(itemStep.locator(`tag[value="${data.vin}"]`));
    await page.click(page.locateWizardButton('Next'));
    // Шаг 8: "Next" в "4. ADD NOTES" до окна подтверждения, без "Submit".
    await page.waitFor(page.locateWizardStep('notes-step'));
    await page.click(page.locateWizardButton('Next'));
    const confirmStep = page.locateWizardStep('confirm-step');
    await page.checkText(confirmStep.locator('app-modal-title .title'), data.confirmationTitle);
    await page.checkVisibility(
      [
        page.locateSummaryRow(queueData.summaryRows.tokensPerLynk, queueData.tokenAmount),
        page.locateSummaryRow(queueData.summaryRows.numberOfVins, queueData.numberOfVinsValue),
        page.locateSummaryRow(queueData.summaryRows.total, queueData.tokenAmount),
      ],
      data.expected.confirmationShown,
    );
    await page.checkVisibility(page.locateWizardButton('Submit'));
    await page.checkRequestCount(page.page, data.purchaseRequest, 0, expectedResult);
  }
}
