import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_AUTO_SHARE_STEP as data } from '../testdata/autoLynkAutoShareStep.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkAutoShareStepFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkAutoShareStepFixtures.js').test>[2]
>[0];

/** Визард "Add lynk" вкладки "QUEUE": шаг "4. AUTO SHARE PROFILES" в зависимости от плана. */
export class AutoLynkAutoShareStepPage extends AutoLynkPurchasePage {
  /**
   * Связывает страницу кейса с браузерной страницей техника A и VIN кейса.
   * @param page Браузерная страница теста.
   * @param testBrowser Браузер теста.
   */
  constructor(
    readonly page: Page,
    testBrowser: Browser,
  ) {
    super(page, testBrowser, data.vin);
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
   * Находит кнопку видимого шага визарда по классу шага и тексту.
   * @param stepClass CSS-класс шага визарда.
   * @param text Текст кнопки.
   * @returns Локатор кнопки шага.
   */
  locateStepButton(stepClass: string, text: string): Locator {
    return this.locateWizardStep(stepClass).getByText(text, { exact: true });
  }

  /**
   * Находит вариант окна автошары по тексту.
   * @param text Ожидаемый текст варианта.
   * @returns Локатор подписи варианта.
   */
  locateAutoShareOption(text: RegExp): Locator {
    return this.locateWizardStep('auto-share-step')
      .locator('app-autoshare-rates-picker app-radio .text')
      .filter({ hasText: text });
  }

  /**
   * Нажимает "Select" у первого плана с указанным названием в окне "2. CHOOSE AUTO LYNK CAPABILITIES".
   * @param plan Название плана.
   */
  async selectPlan(plan: string): Promise<void> {
    const planColumn = this.locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: this.page.locator('.lynk-header__title', { hasText: plan }) })
      .first();
    await this.click(planColumn.getByText('Select', { exact: true }));
    await this.checkText(this.locateStepTitle('queue-item-step'), data.queueItemTitle);
  }

  /**
   * Выбирает тип элемента "VIN" в окне "3. WHAT WOULD YOU LIKE TO ADD?" и вводит VIN кейса.
   */
  async fillVin(): Promise<void> {
    const itemStep = this.locateWizardStep('queue-item-step');
    const typeDropdown = itemStep.locator('app-dropdown.queue-item-step__dropdown');
    await this.click(typeDropdown);
    await this.click(
      typeDropdown.locator('app-dropdown-item').filter({ hasText: data.queueItemType }),
    );
    const vinInput = itemStep.locator('app-multiple-vin-inputs .tagify__input');
    await this.fill(vinInput, this.vin);
    await this.press(vinInput, 'Enter');
    await this.waitFor(itemStep.locator(`tag[value="${this.vin}"]`));
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка QUEUE без VIN кейса.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.removeQueuedVin();
  }

  /**
   * Закрывает визард "Add lynk" без покупки: "Cancel", а на шагах без "Cancel" — крестиком.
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
   * Выполняет Cleanup: закрывает визард без покупки и убирает VIN кейса из QUEUE, если он там оказался.
   */
  async cleanUpCase(): Promise<void> {
    await this.closeWizard();
    await this.openQueue();
    await this.removeQueuedVin();
  }

  /**
   * Сценарий AA-900908-001: шаг "4. AUTO SHARE PROFILES" есть у "Send & Receive" и отсутствует у "Receive Only".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareStepByPlan({
    autoLynkAutoShareStepPage: page,
    expectedResult,
  }: AutoLynkAutoShareStepFixtures): Promise<void> {
    // Шаг 1: "Add lynk" → первый тип машины → "Next".
    await page.click(page.addLynkButton);
    await page.checkText(page.locateStepTitle('vehicle-type-step'), data.vehicleTypeTitle);
    await page.click(page.locateWizardStep('vehicle-type-step').locator('.vehicle-type').first());
    await page.click(page.locateStepButton('vehicle-type-step', 'Next'));
    await page.checkText(page.locateStepTitle('lynk-capability-step'), data.capabilitiesTitle);
    // Шаг 1: "Select" у "Send & Receive", тип "VIN", VIN кейса → "Next".
    await page.selectPlan(data.sendReceivePlan);
    await page.fillVin();
    await page.click(page.locateStepButton('queue-item-step', 'Next'));
    await page.checkVisibility(
      [
        page.locateStepTitle('auto-share-step').filter({ hasText: data.autoShareTitle }),
        page.locateAutoShareOption(data.autoShareOptions.turnOff),
        page.locateAutoShareOption(data.autoShareOptions.turnOn),
      ],
      data.expected.autoShareShown,
    );
    // Шаг 2: "Back" до окна "2. CHOOSE AUTO LYNK CAPABILITIES".
    await page.click(page.locateStepButton('auto-share-step', 'Back'));
    await page.checkText(page.locateStepTitle('queue-item-step'), data.queueItemTitle);
    await page.click(page.locateStepButton('queue-item-step', 'Back'));
    await page.checkText(page.locateStepTitle('lynk-capability-step'), data.capabilitiesTitle);
    // Шаг 2: "Select" у "Receive Only", VIN остаётся → "Next".
    await page.selectPlan(data.receiveOnlyPlan);
    await page.checkVisibility(
      page.locateWizardStep('queue-item-step').locator(`tag[value="${data.vin}"]`),
    );
    await page.click(page.locateStepButton('queue-item-step', 'Next'));
    await page.waitFor(page.locateWizardStep('notes-step'));
    await page.checkElementCount(
      page.locateWizardStep('auto-share-step'),
      0,
      data.expected.autoShareAbsent,
    );
    await page.checkText(page.locateStepTitle('notes-step'), data.notesTitle, expectedResult);
  }
}
