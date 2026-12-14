import type { Locator } from '@playwright/test';
import { AUTO_LYNK_AGENT_SN_SPLIT as data } from '../testdata/autoLynkAgentSnSplit.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.js';

type AutoLynkAgentSnSplitFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkAgentSnSplitFixtures.js').test>[2]
>[0];

/** Шаг "3. WHAT WOULD YOU LIKE TO ADD?" визарда "Add lynk": ввод нескольких Agent SN. */
export class AutoLynkAgentSnSplitPage extends AutoLynkPurchasePage {
  /**
   * Находит видимый шаг выбора добавляемых элементов.
   * @returns Локатор шага "3. WHAT WOULD YOU LIKE TO ADD?".
   */
  get queueItemStep(): Locator {
    return this.locateWizardStep('queue-item-step');
  }

  /**
   * Находит поле ввода Agent SN.
   * @returns Локатор поля ввода тегов Agent SN.
   */
  get agentSnInput(): Locator {
    return this.queueItemStep.locator('app-auto-lynk-add-auto-agents-ids .tagify__input');
  }

  /**
   * Находит добавленные элементы Agent SN.
   * @returns Локатор тегов Agent SN.
   */
  get agentSnTags(): Locator {
    return this.queueItemStep.locator('app-auto-lynk-add-auto-agents-ids tag');
  }

  /**
   * Выполняет Preconditions: вход техником A и вкладка "QUEUE" раздела "Auto Lynk" без Agent SN кейса.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openQueue();
    for (const agentSn of data.agentSns)
      await this.checkElementCount(
        this.page.locator('app-auto-lynk-queue app-table-body-row').filter({ hasText: agentSn }),
        0,
      );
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
   * Сценарий AA-900901-001: Agent SN, введённые через запятую, становятся отдельными элементами.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAgentSnSplit({
    autoLynkAgentSnSplitPage: page,
    expectedResult,
  }: AutoLynkAgentSnSplitFixtures): Promise<void> {
    // Шаг 1 / 1.1: "Add lynk" открывает визард на шаге выбора типа машины.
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
    // Шаг 4: "Select" у плана "Receive Only".
    const planColumn = page
      .locateWizardStep('lynk-capability-step')
      .locator('ul.column_lynk')
      .filter({ has: page.page.locator('.lynk-header__title', { hasText: data.plan }) });
    await page.click(planColumn.getByText(data.selectButton, { exact: true }));
    // Шаг 5: тип "Agent SN" остаётся выбранным.
    await page.checkText(page.queueItemStep.locator('app-modal-title .title'), data.queueItemTitle);
    await page.checkText(
      page.queueItemStep.locator('app-dropdown.queue-item-step__dropdown app-dropdown-match'),
      data.queueItemType,
    );
    // Шаг 6: ввод Agent SN через запятую.
    await page.fill(page.agentSnInput, data.agentSnInput);
    // 6.1: три отдельных элемента в порядке ввода, строка не осталась в поле целиком.
    await page.checkElementCount(
      page.agentSnTags,
      data.agentSns.length,
      data.expected.separateItems,
    );
    for (const [index, agentSn] of data.agentSns.entries())
      await page.checkAttribute(
        page.agentSnTags.nth(index),
        'value',
        agentSn,
        {},
        data.expected.separateItems,
      );
    await page.checkText(page.agentSnInput, '', data.expected.separateItems);
    await page.checkText(
      page.queueItemStep.locator('app-modal-title .subtitle'),
      data.addedCountSubtitle,
      expectedResult,
    );
  }
}
