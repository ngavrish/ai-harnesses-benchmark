import type { Locator } from '@playwright/test';
import { DEMO_WIZARD_PREFILL as data } from '../testdata/demoWizardPrefill.js';
import { EcuProfileAddWizardPrefillPage } from './EcuProfileAddWizardPrefillPage.js';

type DemoWizardPrefillFixtures = Parameters<
  Parameters<typeof import('../testdata/demoWizardPrefillFixtures.js').test>[2]
>[0];

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Вкладка PUBLIC раздела "ECU Profiles": demo-визард из пункта "View demo" меню 3dot первой папки. */
export class DemoWizardPrefillPage extends EcuProfileAddWizardPrefillPage {
  /**
   * Находит хост визарда создания demo ECU-профиля.
   * @returns Локатор хоста demo-визарда.
   */
  override get wizardHost(): Locator {
    return this.page.locator('app-create-demo-ecu-profile-wizard');
  }

  /**
   * Сценарий AA-900269-001: ховер по первой папке Cal ID показывает 3dot (1.1); клик по 3dot
   * открывает дропдаун с "View demo" (2.1); пункт открывает demo-визард на шаге
   * "1. Review applicable vehicles" (3.1) с полями Make, Years, Model, Engine, Transmission
   * и Cal ID выбранного Cal ID (3.2).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDemoWizardPrefill({
    demoWizardPrefillPage: page,
    expectedResult,
  }: DemoWizardPrefillFixtures): Promise<void> {
    // Шаг 1: навести курсор на первую папку Cal ID.
    await page.hover(page.folderRow);
    await page.checkVisibility(page.menuButton, data.expected.menuButton);

    // Шаг 2: нажать кнопку с иконкой 3dot.
    await page.click(page.menuButton);
    await page.checkVisibility([page.menuDropdown, page.viewDemoItem], data.expected.viewDemo);

    // Шаг 3: выбрать опцию "View demo".
    await page.click(page.viewDemoItem);
    // Число активных шагов первым: при двух шагах проверка видимости упала бы на неоднозначности.
    await page.checkElementCount(
      page.activeWizardStep,
      data.activeStepCount,
      data.expected.wizardStep,
    );
    await page.checkVisibility(
      [page.activeWizardStep, page.activeStepTitle],
      data.expected.wizardStep,
    );
    await page.checkText(
      page.activeStepTitle,
      formatExactText(data.stepTitle),
      data.expected.wizardStep,
    );

    const { fields, applicableVehicles } = page.calIdValues;
    for (const [label, value] of Object.entries(fields) as [keyof typeof fields, string][])
      await page.checkText(page.getFieldValue(label), formatExactText(value), expectedResult);
    // Сверка со столбцами таблицы: "Cal ID" и "Applicable Vehicles" ("Years Model Engine").
    await page.checkText(
      page.getFieldValue('Cal ID'),
      formatExactText(page.folder.calId),
      expectedResult,
    );
    await page.checkEqual(
      await page.readVehicleSummary(),
      applicableVehicles,
      'поля Years Model Engine demo-визарда и столбец Applicable Vehicles',
      expectedResult,
    );
  }
}
