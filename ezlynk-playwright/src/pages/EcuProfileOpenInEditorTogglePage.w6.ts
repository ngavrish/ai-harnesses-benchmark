import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OPEN_IN_EDITOR_TOGGLE as data } from '../testdata/ecuProfileOpenInEditorToggle.w6.js';
import { ECU_PROFILE_PROPRIETARY } from '../testdata/ecuProfileProprietary.w6.js';
import { EcuProfileDefaultRateTagPage } from './EcuProfileDefaultRateTagPage.w6.js';

type OpenInEditorToggleFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOpenInEditorToggleFixtures.w6.js').test>[2]
>[0];

const { stepTitles } = ECU_PROFILE_PROPRIETARY;

/**
 * Шаг "6. Create as" визарда "Create ECU Profile" папки Cal ID (AA-900421-001): чекбокс "Open in Editor"
 * вручную выключается и включается при выбранных "DRAFT PROFILE" и "PUBLIC PROFILE".
 * Работает только через UI: состояние чекбокса и переключателей читается с экрана (классы checked),
 * профиль не создаётся, уборка закрывает визард и удаляет скачанный файл.
 */
export class EcuProfileOpenInEditorTogglePage extends EcuProfileDefaultRateTagPage {
  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Находит переключатель "PUBLIC PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get publicProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "6. Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит точку выбора переключателя "DRAFT PROFILE" (класс checked, когда выбран).
   * @returns Локатор точки выбора.
   */
  get draftProfileDot(): Locator {
    return this.draftProfileRadio.locator('.dot');
  }

  /**
   * Находит точку выбора переключателя "PUBLIC PROFILE" (класс checked, когда выбран).
   * @returns Локатор точки выбора.
   */
  get publicProfileDot(): Locator {
    return this.publicProfileRadio.locator('.dot');
  }

  /**
   * Находит значок чекбокса "Open in Editor" (класс checked, когда включён).
   * @returns Локатор значка чекбокса.
   */
  get openInEditorIcon(): Locator {
    return this.openInEditorBox.locator('.icon');
  }

  /**
   * Проверяет, что чекбокс "Open in Editor" включён.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkOpenInEditorOn(expectedResult?: string): Promise<void> {
    await this.checkClass(this.openInEditorIcon, data.checkedClass, expectedResult);
  }

  /**
   * Проверяет, что чекбокс "Open in Editor" выключен.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkOpenInEditorOff(expectedResult?: string): Promise<void> {
    await this.checkAttribute(
      this.openInEditorIcon,
      'class',
      data.checkedClass,
      { not: true },
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, ECM-файл, визард пройден до шага "6. Create as",
   * выбран "DRAFT PROFILE" и включён "Open in Editor".
   */
  async prepareOpenInEditorToggleCase(): Promise<void> {
    await this.logIn();
    await this.saveCaseEcmFile();
    await this.openConfigurationStep(data.profileName);
    await this.click(this.ecmNoConfigItem);
    await this.checkClass(this.ecmNoConfigItem, /\bcheck\b/);
    await this.openNextStepPersistently(stepTitles.details);
    await this.openNextStepPersistently(stepTitles.createAs);
    await this.waitFor(this.openInEditorIcon);
    if (!(await this.draftProfileDot.getAttribute('class'))?.match(data.checkedClass))
      await this.click(this.draftProfileRadio.locator('label'));
    await this.checkClass(this.draftProfileDot, data.checkedClass);
    if (!(await this.openInEditorIcon.getAttribute('class'))?.match(data.checkedClass))
      await this.click(this.openInEditorBox);
    await this.checkOpenInEditorOn();
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанный файл.
   */
  async cleanUpOpenInEditorToggleCase(): Promise<void> {
    await cleanUpAll([() => this.closeCreationWizard(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900421-001: чекбокс "Open in Editor" выключается и включается при "DRAFT PROFILE"
   * (1.1, 2.1), выключается сам при выборе "PUBLIC PROFILE" (3.1) и снова включается вручную (4.1).
   * @param fixtures Визард на шаге "6. Create as" и текст последнего пункта.
   */
  static async checkOpenInEditorToggle({
    openInEditorTogglePage: page,
    expectedResult,
  }: OpenInEditorToggleFixtures): Promise<void> {
    // Шаг 1: выключить "Open in Editor".
    await page.click(page.openInEditorBox);
    await page.checkOpenInEditorOff(data.expected.switchedOff);
    await page.checkClass(page.draftProfileDot, data.checkedClass, data.expected.switchedOff);

    // Шаг 2: включить "Open in Editor".
    await page.click(page.openInEditorBox);
    await page.checkOpenInEditorOn(data.expected.switchedOnDraft);
    await page.checkClass(page.draftProfileDot, data.checkedClass, data.expected.switchedOnDraft);

    // Шаг 3: выбрать "PUBLIC PROFILE".
    await page.click(page.publicProfileRadio.locator('label'));
    await page.checkClass(page.publicProfileDot, data.checkedClass);
    await page.checkOpenInEditorOff(data.expected.autoOff);

    // Шаг 4: включить "Open in Editor".
    await page.click(page.openInEditorBox);
    await page.checkOpenInEditorOn(data.expected.switchedOnPublic);
    await page.checkClass(page.publicProfileDot, data.checkedClass, expectedResult);
  }
}
