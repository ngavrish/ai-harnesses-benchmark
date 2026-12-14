import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_MULTIPLE_VIN as data } from '../testdata/autoLynkMultipleVin.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkMultipleVinFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkMultipleVinFixtures.js').test>[2]
>[0];

/** Визард "Add lynk" вкладки "QUEUE" с несколькими VIN, введёнными через запятую. */
export class AutoLynkMultipleVinPage extends AutoLynkPurchasePage {
  /**
   * Связывает страницу кейса с браузерной страницей техника.
   * @param page Браузерная страница теста.
   * @param testBrowser Браузер теста.
   */
  constructor(
    readonly page: Page,
    private readonly testBrowser: Browser,
  ) {
    super(page, testBrowser, data.firstVin);
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @param stepClass CSS-класс шага визарда.
   * @returns Локатор заголовка шага.
   */
  locateStepTitle(stepClass: string): Locator {
    return this.locateWizardStep(stepClass).locator('app-modal-title .title');
  }

  /**
   * Удаляет VIN 1 и VIN 2 кейса из QUEUE, если они в списке.
   */
  async removeCaseVins(): Promise<void> {
    for (const vin of data.vins) {
      await new AutoLynkPurchasePage(this.page, this.testBrowser, vin).removeQueuedVin();
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка QUEUE без VIN 1 и VIN 2.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.removeCaseVins();
  }

  /**
   * Закрывает визард "Add lynk" без покупки: "Cancel", а на шаге подтверждения без "Cancel" — крестиком.
   */
  async closeWizard(): Promise<void> {
    if ((await this.wizardStep.count()) === 0) return;
    const cancel = this.locateWizardButton('Cancel');
    await this.click(
      (await cancel.count()) > 0 ? cancel : this.wizardStep.locator('app-modal-close-button'),
    );
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Выполняет Cleanup: закрывает визард без покупки и убеждается, что VIN не попали в QUEUE.
   */
  async cleanUpCase(): Promise<void> {
    await this.closeWizard();
    await this.openQueue();
    await this.removeCaseVins();
  }

  /**
   * Сценарий AA-900905-001: два VIN через запятую дают "Number of VINs" = 2 в окне подтверждения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCommaSeparatedVins({
    autoLynkMultipleVinPage: page,
    expectedResult,
  }: AutoLynkMultipleVinFixtures): Promise<void> {
    const { firstVin, secondVin } = data;
    // Шаг 1: "Add lynk".
    await page.click(page.addLynkButton);
    await page.checkText(
      page.locateStepTitle('vehicle-type-step'),
      data.vehicleTypeTitle,
      data.expected.wizardOpened,
    );
    // Шаги 2–3: первый тип машины → "Next".
    const vehicleTypeStep = page.locateWizardStep('vehicle-type-step');
    await page.click(vehicleTypeStep.locator('.vehicle-type').first());
    await page.click(page.locateWizardButton('Next'));
    // Шаг 4: "Select" у плана "Receive Only".
    const planColumn = page
      .locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: page.page.locator('.lynk-header__title', { hasText: data.plan }) });
    await page.click(planColumn.getByText('Select', { exact: true }));
    // Шаг 5: тип элемента "VIN".
    const itemStep = page.locateWizardStep('queue-item-step');
    await page.checkText(page.locateStepTitle('queue-item-step'), data.queueItemTitle);
    const typeDropdown = itemStep.locator('app-dropdown.queue-item-step__dropdown');
    await page.click(typeDropdown);
    await page.click(
      typeDropdown.locator('app-dropdown-item').filter({ hasText: data.queueItemType }),
    );
    // Шаги 6–7: VIN 1, затем через запятую VIN 2 в том же поле.
    const vinInput = itemStep.locator('app-multiple-vin-inputs .tagify__input');
    await page.fill(vinInput, firstVin);
    await page.press(vinInput, data.vinSeparator);
    await page.waitFor(itemStep.locator(`tag[value="${firstVin}"]`));
    await page.fill(vinInput, secondVin);
    // Шаг 8: "Next", затем "Next" в "4. ADD NOTES".
    await page.click(page.locateWizardButton('Next'));
    await page.checkText(page.locateStepTitle('notes-step'), data.notesTitle);
    await page.click(page.locateWizardButton('Next'));
    await page.waitFor(page.locateWizardStep('confirm-step'));
    await page.checkVisibility(
      page.locateSummaryRow(data.numberOfVinsTitle, data.numberOfVinsValue),
      expectedResult,
    );
  }
}
