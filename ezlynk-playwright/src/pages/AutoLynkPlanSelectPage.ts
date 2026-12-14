import type { Locator } from '@playwright/test';
import { AUTO_LYNK_PLAN_SELECT as data } from '../testdata/autoLynkPlanSelect.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkPlanSelectFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkPlanSelectFixtures.js').test>[2]
>[0];

/** Шаг "2. CHOOSE AUTO LYNK CAPABILITIES" визарда "Add lynk": планы, их возможности и цены. */
export class AutoLynkPlanSelectPage extends AutoLynkPurchasePage {
  /**
   * Находит видимый шаг выбора плана.
   * @returns Локатор шага "2. CHOOSE AUTO LYNK CAPABILITIES".
   */
  get capabilityStep(): Locator {
    return this.locateWizardStep('lynk-capability-step');
  }

  /**
   * Находит колонки планов шага выбора плана.
   * @returns Локатор колонок планов.
   */
  get planColumns(): Locator {
    return this.capabilityStep.locator('ul.column_lynk');
  }

  /**
   * Находит подпись строки таблицы планов в столбце подписей.
   * @param title Текст подписи строки.
   * @returns Локатор подписи строки.
   */
  locateRowTitle(title: string): Locator {
    return this.capabilityStep
      .locator('ul.column_description .column__key')
      .filter({ hasText: new RegExp(`^\\s*${title}\\s*$`, 'i') });
  }

  /**
   * Выполняет Preconditions: вход техником A и вкладка "QUEUE" раздела "Auto Lynk".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
  }

  /**
   * Выполняет Cleanup: закрывает визард "Add lynk" без покупки — "Cancel", а на шаге без "Cancel"
   * крестиком окна.
   */
  async cleanUpCase(): Promise<void> {
    if ((await this.wizardStep.count()) === 0) return;
    const cancel = this.locateWizardButton('Cancel');
    await this.click(
      (await cancel.count()) > 0 ? cancel : this.wizardStep.locator('app-modal-close-button'),
    );
    await this.checkElementCount(this.wizardStep, 0);
  }

  /**
   * Сценарий AA-900898-001: шаг выбора плана без предвыбора, у каждого плана "Select", возможности и цена.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPlanInformation({
    autoLynkPlanSelectPage: page,
    expectedResult,
  }: AutoLynkPlanSelectFixtures): Promise<void> {
    // Шаг 1: "Add lynk".
    await page.click(page.addLynkButton);
    const vehicleTypeStep = page.locateWizardStep('vehicle-type-step');
    await page.checkText(
      vehicleTypeStep.locator('app-modal-title .title'),
      data.vehicleTypeTitle,
      data.expected.wizardOpened,
    );
    // Шаги 2–3: первый тип машины → "Next".
    await page.click(vehicleTypeStep.locator('.vehicle-type').first());
    await page.click(page.locateWizardButton(data.nextButton));
    // 3.1: окно выбора плана, у каждого плана своя "Select", ничего не выбрано.
    const step = page.capabilityStep;
    await page.checkText(
      step.locator('app-modal-title .title'),
      data.capabilitiesTitle,
      data.expected.noPlanPreselected,
    );
    const selectButtons = step.getByText(data.selectButton, { exact: true });
    await page.waitFor(selectButtons.first());
    const planCount = await page.planColumns.count();
    await page.checkMinimum(planCount, 1, 'Число планов', data.expected.noPlanPreselected);
    await page.checkElementCount(selectButtons, planCount, data.expected.noPlanPreselected);
    for (let index = 0; index < planCount; index += 1) {
      await page.checkElementCount(
        page.planColumns.nth(index).getByText(data.selectButton, { exact: true }),
        1,
        data.expected.noPlanPreselected,
      );
    }
    await page.checkElementCount(
      step.locator(data.selectedMarker),
      0,
      data.expected.noPlanPreselected,
    );
    await page.checkElementCount(
      step.getByText(data.nextButton, { exact: true }),
      0,
      data.expected.noPlanPreselected,
    );
    // Шаг 4 / 4.1: у каждого плана название, возможности и цена в токенах.
    for (let index = 0; index < planCount; index += 1) {
      const column = page.planColumns.nth(index);
      await page.checkVisibility(
        column.locator('.lynk-header__title'),
        data.expected.planInformation,
      );
      await page.checkElementCount(
        column
          .locator('.lynk-cell:not(.lynk-cell_tokens)')
          .filter({ has: page.page.locator(data.capabilityValue) }),
        data.capabilityRows.length,
        data.expected.planInformation,
      );
      await page.checkText(
        column.locator('.lynk-cell_tokens .lynk-cell__price'),
        data.tokenAmount,
        data.expected.planInformation,
      );
    }
    await page.checkVisibility(
      data.capabilityRows.map((title) => page.locateRowTitle(title)),
      data.expected.planInformation,
    );
    await page.checkVisibility(page.locateRowTitle(data.priceRow), expectedResult);
  }
}
