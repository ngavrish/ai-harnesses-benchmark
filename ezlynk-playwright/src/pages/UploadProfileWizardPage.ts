import type { Locator } from '@playwright/test';
import { UPLOAD_PROFILE_WIZARD as data } from '../testdata/uploadProfileWizard.js';
import { DemoVehicleSelectionPage } from './DemoVehicleSelectionPage.js';

type UploadProfileWizardFixtures = Parameters<
  Parameters<typeof import('../testdata/uploadProfileWizardFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги выражения: 'i' — без учёта регистра (заглавные буквы рисует CSS).
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Пустая страница "ECU EDITOR", пункт "Upload ECU Profile" меню "Open ECU Profile" и шаг
 * "1. Choose applicable vehicles" визарда создания ECU-профиля.
 */
export class UploadProfileWizardPage extends DemoVehicleSelectionPage {
  /**
   * Находит пункт "Upload ECU Profile" меню "Open ECU Profile".
   * @returns Локатор пункта меню.
   */
  get uploadProfileOption(): Locator {
    return this.page
      .locator('app-ecu-editor-menu app-context-menu-item')
      .filter({ hasText: buildExactPattern(data.uploadOption) });
  }

  /**
   * Находит визард создания ECU-профиля.
   * @returns Локатор хоста визарда.
   */
  override get wizard(): Locator {
    return this.page.locator('app-create-ecu-profile-wizard-modal');
  }

  /**
   * Находит отображаемые поля активного шага визарда.
   * @returns Локатор видимых пар "название — значение".
   */
  override get vehicleFields(): Locator {
    return this.wizardStep.locator('app-pair:visible');
  }

  /**
   * Находит выпадающий список поля машины.
   * @param label Название поля.
   * @returns Локатор выпадающего списка.
   */
  findVehicleDropdown(label: string): Locator {
    return this.findVehicleField(label).locator('app-dropdown');
  }

  /**
   * Сценарий AA-900265-001: "Open ECU Profile" > "Upload ECU Profile" открывает шаг
   * "1. Choose applicable vehicles", где машина выбирается вручную, а "Cal ID" заполняется по ней.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkUploadWizardManualVehicle({
    uploadWizardPage: page,
    expectedResult,
  }: UploadProfileWizardFixtures): Promise<void> {
    const { expected } = data;

    // Preconditions: открыт дропдаун "Open ECU Profile".
    await page.click(page.openProfileButton);
    await page.waitFor(page.uploadProfileOption);

    // Шаг 1: "Upload ECU Profile"; 1.1 — визард на шаге "1. Choose applicable vehicles".
    await page.click(page.uploadProfileOption);
    await page.checkVisibility(page.wizardStep, expected.wizardStep);
    await page.checkText(
      page.wizardStepTitle,
      buildExactPattern(data.stepTitle, 'i'),
      expected.wizardStep,
    );

    // 1.2 — поля машины: доступные выпадающие списки, значения выбираются вручную.
    for (const { field, value } of data.vehicle) {
      const dropdown = page.findVehicleDropdown(field);
      await page.checkVisibility(dropdown, expected.vehicleFields);
      await page.checkClass(dropdown, /^(?!.*\bdisabled\b)/, expected.vehicleFields);
      await page.selectVehicleValue(field, value);
      await page.checkText(
        dropdown.locator('app-dropdown-match .content'),
        buildExactPattern(value),
        expected.vehicleFields,
      );
    }

    // 1.2 — "Cal ID" заполнен по выбранной вручную машине.
    await page.checkVisibility(page.findVehicleField(data.calIdField), expected.vehicleFields);
    await page.checkText(
      page.findVehicleFieldContent(data.calIdField),
      buildExactPattern(data.calId),
      expectedResult,
    );
  }
}
