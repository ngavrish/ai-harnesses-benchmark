import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OEM_TOGGLE_CORRECTIONS as data } from '../testdata/ecuProfileOemToggleCorrections.w5.js';
import { EcuProfileFilesCorrectionsPage } from './EcuProfileFilesCorrectionsPage.w5.js';

type ToggleCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemToggleCorrectionsFixtures.w5-1.js').test>[2]
>[0];

type OemAnswer = keyof typeof data.oemAnswers;

/**
 * Шаг "3. Upload binary files" визарда "Add ECU Profile" с ECM-файлом "AAT-REAL ECMTCM 1"
 * и подготовка кейса AA-900413-001 (ручное переключение "Perform file corrections" при любом ответе OEM).
 * Профиль-источник ищется прокруткой списка PUBLIC, файл скачивается и загружается через UI;
 * профиль в визарде не создаётся.
 */
export class EcuProfileOemToggleCorrectionsPage extends EcuProfileFilesCorrectionsPage {
  /** Вход выполнен: без него закрывать визард незачем. */
  private loggedIn = false;

  /**
   * Находит вариант ответа поля "Is this file OEM?" блока "ECM BINARY FILE".
   * @param answer Ответ: Yes или No.
   * @returns Локатор переключателя.
   */
  getEcmOemRadio(answer: OemAnswer): Locator {
    return this.ecmUploadBlock
      .locator('.oem app-radio')
      .filter({ hasText: data.oemAnswers[answer] });
  }

  /**
   * Находит отмеченную точку варианта ответа "Is this file OEM?" блока ECM.
   * @param answer Ответ: Yes или No.
   * @returns Локатор отмеченной точки.
   */
  getCheckedOemDot(answer: OemAnswer): Locator {
    return this.getEcmOemRadio(answer).locator('.dot.checked');
  }

  /**
   * Находит все отмеченные варианты поля "Is this file OEM?" блока ECM.
   * @returns Локатор отмеченных точек.
   */
  get selectedOemDots(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio .dot.checked');
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Открывает визард для Cal ID кейса, вводит имя профиля, загружает ECM-файл и выбирает "Yes".
   */
  async openCaseUploadStep(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openNextWizardStep(data.stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.getEcmOemRadio('yes').locator('label'));
    await this.waitFor(this.getCheckedOemDot('yes'));
  }

  /**
   * Закрывает визард крестиком без создания профиля, если он открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход, скачивание ECM-файла, визард на шаге "3. Upload binary files"
   * с ECM-файлом и ответом "Yes" на "Is this file OEM?".
   */
  async prepareToggleCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.saveCaseEcmFile();
    await this.openCaseUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанный файл.
   */
  async cleanUpToggleCorrectionsCase(): Promise<void> {
    await cleanUpAll([() => this.closeWizardIfOpen(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900413-001: "Perform file corrections" включается и выключается вручную при "Yes" и "No".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCorrectionsToggle({
    toggleCorrectionsPage: page,
    expectedResult,
  }: ToggleCorrectionsFixtures): Promise<void> {
    const { expected } = data;
    const corrections = page.wizardCorrectionsSwitch;

    // Шаг 1: включить "Perform file corrections".
    await page.click(page.wizardCorrectionsSlider);
    await page.checkCheckbox(corrections, {}, expected.switchOnYes);
    await page.checkElementCount(page.getCheckedOemDot('yes'), 1, expected.switchOnYes);
    await page.checkElementCount(page.selectedOemDots, 1, expected.switchOnYes);

    // Шаг 2: выключить "Perform file corrections".
    await page.click(page.wizardCorrectionsSlider);
    await page.checkCheckbox(corrections, { not: true }, expected.switchOffYes);
    await page.checkElementCount(page.getCheckedOemDot('yes'), 1, expected.switchOffYes);
    await page.checkElementCount(page.selectedOemDots, 1, expected.switchOffYes);

    // Шаг 3: выбрать "No" в "Is this file OEM?".
    await page.click(page.getEcmOemRadio('no').locator('label'));
    await page.checkElementCount(page.getCheckedOemDot('no'), 1, expected.switchOnNo);
    await page.checkCheckbox(corrections, {}, expected.switchOnNo);

    // Шаг 4: выключить "Perform file corrections".
    await page.click(page.wizardCorrectionsSlider);
    await page.checkElementCount(page.getCheckedOemDot('no'), 1, expected.switchOffNo);
    await page.checkElementCount(page.selectedOemDots, 1, expected.switchOffNo);
    await page.checkCheckbox(corrections, { not: true }, expectedResult);
  }
}
