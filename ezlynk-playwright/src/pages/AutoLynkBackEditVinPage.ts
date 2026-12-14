import type { Browser, Locator, Page } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as queueData } from '../testdata/autoLynkPurchase.js';
import { AUTO_LYNK_BACK_EDIT_VIN as data } from '../testdata/autoLynkBackEditVin.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkBackEditVinFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkBackEditVinFixtures.js').test>[2]
>[0];

/** Визард "Add lynk" техника A: возврат из "4. ADD NOTES" на шаг 3 и замена VIN до покупки. */
export class AutoLynkBackEditVinPage extends AutoLynkPurchasePage {
  /**
   * Связывает страницу кейса с браузерной страницей техника и VIN кейса AA-900911-001.
   * @param page Браузерная страница теста.
   * @param testBrowser Браузер теста (нужен базовой странице QUEUE).
   * @param vin VIN, строку которого страница ищет в QUEUE; по умолчанию VIN 1 кейса.
   */
  constructor(
    page: Page,
    private readonly testBrowser: Browser,
    vin: string = data.firstVin,
  ) {
    super(page, testBrowser, vin);
  }

  /**
   * Находит кнопку закрытия (крестик) открытого шага визарда "Add lynk".
   * @returns Локатор крестика активного шага.
   */
  get wizardCloseButton(): Locator {
    return this.wizardStep.locator('app-modal-close-button');
  }

  /**
   * Находит окно "3. WHAT WOULD YOU LIKE TO ADD?" визарда.
   * @returns Локатор шага выбора элементов.
   */
  get itemStep(): Locator {
    return this.locateWizardStep('queue-item-step');
  }

  /**
   * Находит тег введённого VIN в окне "3. WHAT WOULD YOU LIKE TO ADD?".
   * @param vin VIN тега.
   * @returns Локатор тега VIN.
   */
  locateVinTag(vin: string): Locator {
    return this.itemStep.locator(`app-multiple-vin-inputs tag[value="${vin}"]`);
  }

  /**
   * Вводит VIN в поле окна "3. WHAT WOULD YOU LIKE TO ADD?" и дожидается его тега.
   * @param vin Вводимый VIN.
   */
  async addVin(vin: string): Promise<void> {
    const vinInput = this.itemStep.locator('app-multiple-vin-inputs .tagify__input');
    await this.fill(vinInput, vin);
    await this.press(vinInput, 'Enter');
    await this.waitFor(this.locateVinTag(vin));
  }

  /**
   * Удаляет VIN 1 и VIN 2 кейса из QUEUE, если они там есть.
   */
  async removeCaseVins(): Promise<void> {
    await this.removeQueuedVin();
    await new AutoLynkBackEditVinPage(
      this.page,
      this.testBrowser,
      data.secondVin,
    ).removeQueuedVin();
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка "QUEUE" без VIN кейса.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    await this.removeCaseVins();
  }

  /**
   * Выполняет Cleanup: закрывает визард без покупки и убирает VIN кейса из "QUEUE", если они там появились.
   */
  override async cleanUpCase(): Promise<void> {
    if ((await this.wizardStep.count()) > 0) {
      await this.click(this.wizardCloseButton);
      await this.checkElementCount(this.wizardStep, 0);
    }
    await this.openQueue();
    await this.removeCaseVins();
  }

  /**
   * Сценарий AA-900911-001: визард "Add lynk" доходит до "4. ADD NOTES", "Back" возвращает на шаг 3
   * с введённым VIN 1, VIN 1 заменяется на VIN 2; покупка не подтверждается.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBackEditVin({
    autoLynkBackEditVinPage: page,
    expectedResult,
  }: AutoLynkBackEditVinFixtures): Promise<void> {
    page.trackRequests(page.page, data.purchaseRequest);
    // Шаг 1: визард "Add lynk" с планом "Receive Only" и VIN 1 до "4. ADD NOTES", без "Submit".
    await page.click(page.addLynkButton);
    await page.waitFor(page.locateWizardStep('vehicle-type-step'));
    await page.click(page.locateWizardButton('Next'));
    const planColumn = page
      .locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: page.page.locator('.lynk-header__title', { hasText: data.plan }) });
    await page.click(planColumn.getByText('Select', { exact: true }));
    const typeDropdown = page.itemStep.locator('app-dropdown.queue-item-step__dropdown');
    await page.click(typeDropdown);
    await page.click(
      typeDropdown.locator('app-dropdown-item').filter({ hasText: queueData.queueItemType }),
    );
    await page.addVin(data.firstVin);
    await page.click(page.locateWizardButton('Next'));
    const notesStep = page.locateWizardStep('notes-step');
    await page.checkText(notesStep.locator('app-modal-title .title'), data.notesStepTitle);
    // Шаг 2: "Back".
    await page.click(page.locateWizardButton('Back'));
    await page.checkText(page.itemStep.locator('app-modal-title .title'), data.itemStepTitle);
    await page.checkVisibility(page.locateVinTag(data.firstVin), data.expected.returnedBack);
    // Шаг 3: замена VIN 1 на VIN 2.
    await page.click(page.locateVinTag(data.firstVin).locator('.tagify__tag__removeBtn'));
    await page.addVin(data.secondVin);
    await page.checkElementCount(page.locateVinTag(data.firstVin), 0, data.expected.dataEdited);
    await page.checkRequestCount(page.page, data.purchaseRequest, 0);
    await page.checkVisibility(page.locateVinTag(data.secondVin), expectedResult);
  }
}
