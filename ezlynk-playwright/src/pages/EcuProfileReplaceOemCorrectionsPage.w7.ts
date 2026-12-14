import type { Locator } from '@playwright/test';
import { ECU_PROFILE_REPLACE_OEM_CORRECTIONS as data } from '../testdata/ecuProfileReplaceOemCorrections.js';
import { EcuProfileOemCorrectionsPage } from './EcuProfileOemCorrectionsPage.w7.js';

type ReplaceOemCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceOemCorrectionsFixtures.w7.js').test>[2]
>[0];

/**
 * Шаг "2. Upload binary files" визарда замены профиля "AAT-REAL ECMTCM 1" с "Create a new profile"
 * и подготовка кейса AA-900520-001 (вопрос "Is this file OEM?" и "Perform file corrections").
 */
export class EcuProfileReplaceOemCorrectionsPage extends EcuProfileOemCorrectionsPage {
  /**
   * Находит визард замены профиля; шаги, блоки загрузки и крестик ищутся внутри него.
   * @returns Локатор визарда "Replace profile".
   */
  override get creationWizard(): Locator {
    return this.page.locator('app-replace-ecu-profile-wizard');
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага "1. Choose replacement option".
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Открывает визард замены профиля "AAT-REAL ECMTCM 1" с вкладки INFO, нажимает "Next" при
   * "Create a new profile" и загружает ECM- и TCM-файлы на шаге "2. Upload binary files".
   */
  override async openCaseUploadStep(): Promise<void> {
    const id = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.replaceOption));
    await this.checkText(this.activeTitle, data.stepTitles.option);
    await this.checkClass(this.creatingToggleDot, /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.selectBinaryFile('tcm');
  }

  /**
   * Сценарий AA-900520-001: в визарде замены "Yes" оставляет "Perform file corrections" ECM выключенным,
   * "No" автоматически включает его у TCM.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceOemCorrections({
    replaceOemCorrectionsPage: page,
    expectedResult,
  }: ReplaceOemCorrectionsFixtures): Promise<void> {
    const { expected } = data;

    // Исходное состояние: оба переключателя выключены, иначе 1.1 и 2.1 проходили бы вхолостую.
    await page.checkCheckbox(page.getCorrectionsSwitch('ecm'), { not: true }, expected.ecmYes);
    await page.checkCheckbox(page.getCorrectionsSwitch('tcm'), { not: true }, expected.tcmNo);

    // Шаг 1: "Yes" в блоке "ECM BINARY FILE".
    await page.click(page.getOemRadio('ecm', 'yes').locator('label'));
    await page.checkClass(
      page.getOemRadio('ecm', 'yes').locator('.dot'),
      /\bchecked\b/,
      expected.ecmYes,
    );
    await page.checkElementCount(page.getSelectedOemDots('ecm'), 1, expected.ecmYes);
    await page.checkCheckbox(page.getCorrectionsSwitch('ecm'), { not: true }, expected.ecmYes);

    // Шаг 2: "No" в блоке "TCM BINARY FILE".
    await page.click(page.getOemRadio('tcm', 'no').locator('label'));
    await page.checkClass(
      page.getOemRadio('tcm', 'no').locator('.dot'),
      /\bchecked\b/,
      expected.tcmNo,
    );
    await page.checkElementCount(page.getSelectedOemDots('tcm'), 1, expected.tcmNo);
    await page.checkCheckbox(page.getCorrectionsSwitch('tcm'), {}, expectedResult);
  }
}
