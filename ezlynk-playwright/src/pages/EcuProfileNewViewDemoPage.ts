import type { Locator } from '@playwright/test';
import { ECU_PROFILE_ADD_WIZARD_PREFILL as wizardData } from '../testdata/ecuProfileAddWizardPrefill.js';
import { ECU_PROFILE_NEW_VIEW_DEMO as data } from '../testdata/ecuProfileNewViewDemo.js';
import { EcuProfileNewCreateProfilePage } from './EcuProfileNewCreateProfilePage.js';

type NewViewDemoFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNewViewDemoFixtures.js').test>[2]
>[0];

/**
 * Строит регулярное выражение точного текста элемента с пробелами по краям.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/** Раздел "ECU Profiles": "+ New" → "View demo" на странице первой папки Cal ID вкладки PUBLIC. */
export class EcuProfileNewViewDemoPage extends EcuProfileNewCreateProfilePage {
  /**
   * Находит хост визарда создания demo ECU-профиля.
   * @returns Локатор хоста demo-визарда.
   */
  override get wizardHost(): Locator {
    return this.page.locator('app-create-demo-ecu-profile-wizard');
  }

  /**
   * Находит опцию "View demo" дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get viewDemoOption(): Locator {
    return this.newDropdown
      .locator('app-context-menu-item')
      .filter({ hasText: formatExactText(data.viewDemoOption) });
  }

  /**
   * Сценарий AA-900274-001: "+ New" открывает дропдаун с "View demo" (1.1); опция открывает
   * demo-визард на шаге "1. Review applicable vehicles" (2.1) с полями Make, Years, Model, Engine,
   * Transmission и Cal ID открытого Cal ID (2.2).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNewViewDemo({
    newViewDemoPage: page,
    expectedResult,
  }: NewViewDemoFixtures): Promise<void> {
    // Шаг 1: нажать "+ New".
    await page.click(page.newButton);
    await page.checkVisibility([page.newDropdown, page.viewDemoOption], data.expected.dropdown);

    // Шаг 2: выбрать "View demo".
    await page.click(page.viewDemoOption);
    // Число активных шагов первым: при двух шагах проверка видимости упала бы на неоднозначности.
    await page.checkElementCount(
      page.activeWizardStep,
      wizardData.activeStepCount,
      data.expected.wizardStep,
    );
    await page.checkVisibility(
      [page.activeWizardStep, page.activeStepTitle],
      data.expected.wizardStep,
    );
    await page.checkText(
      page.activeStepTitle,
      formatExactText(wizardData.stepTitle),
      data.expected.wizardStep,
    );

    const { fields, applicableVehicles } = page.calIdValues;
    for (const label of wizardData.fieldLabels)
      await page.checkText(
        page.getFieldValue(label),
        formatExactText(fields[label]),
        expectedResult,
      );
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
