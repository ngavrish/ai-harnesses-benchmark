import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OEM_TOGGLE_CORRECTIONS as data } from '../testdata/ecuProfileOemToggleCorrections.js';
import { EcuProfileProprietaryPage } from './EcuProfileProprietaryPage.w5.js';

type ToggleCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemToggleCorrectionsFixtures.w5.js').test>[2]
>[0];

type OemAnswer = keyof typeof data.oemAnswers;

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Шаг "3. Upload binary files" визарда "Add ECU Profile" с ECM-файлом "AAT-REAL ECMTCM 1"
 * и подготовка кейса AA-900413-001 (ручное переключение "Perform file corrections" при любом ответе OEM).
 */
export class EcuProfileOemToggleCorrectionsPage extends EcuProfileProprietaryPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

  /**
   * Находит вариант ответа поля "Is this file OEM?" блока "ECM BINARY FILE".
   * @param answer Ответ: Yes или No.
   * @returns Локатор переключателя.
   */
  getEcmOemRadio(answer: OemAnswer): Locator {
    return this.getUploadBlock('ecm')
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
    return this.getUploadBlock('ecm').locator('.oem app-radio .dot.checked');
  }

  /**
   * Находит ползунок переключателя "Perform file corrections" блока ECM.
   * @returns Локатор ползунка, по которому кликает пользователь.
   */
  get correctionsSlider(): Locator {
    return this.getUploadBlock('ecm').locator(
      'app-round-switch[formcontrolname="performFileCorrections"] .slider',
    );
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит id профиля-источника файлов в полном списке корня PUBLIC через API стенда.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async findSourceProfileId(): Promise<number> {
    const path = data.api.publicProfiles;
    const body = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    const source = (body.profiles ?? []).find((item) => item.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    return source.id;
  }

  /**
   * Скачивает ECM-файл со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveCaseEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openRoute(data.routes.publicFolder);
    const id = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    await this.saveSourceFile('ecm');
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
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectBinaryFile('ecm');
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
    const corrections = page.getCorrectionsSwitch('ecm');

    // Шаг 1: включить "Perform file corrections".
    await page.click(page.correctionsSlider);
    await page.checkCheckbox(corrections, {}, expected.switchOnYes);
    await page.checkElementCount(page.getCheckedOemDot('yes'), 1, expected.switchOnYes);
    await page.checkElementCount(page.selectedOemDots, 1, expected.switchOnYes);

    // Шаг 2: выключить "Perform file corrections".
    await page.click(page.correctionsSlider);
    await page.checkCheckbox(corrections, { not: true }, expected.switchOffYes);
    await page.checkElementCount(page.getCheckedOemDot('yes'), 1, expected.switchOffYes);
    await page.checkElementCount(page.selectedOemDots, 1, expected.switchOffYes);

    // Шаг 3: выбрать "No" в "Is this file OEM?".
    await page.click(page.getEcmOemRadio('no').locator('label'));
    await page.checkElementCount(page.getCheckedOemDot('no'), 1, expected.switchOnNo);
    await page.checkCheckbox(corrections, {}, expected.switchOnNo);

    // Шаг 4: выключить "Perform file corrections".
    await page.click(page.correctionsSlider);
    await page.checkElementCount(page.getCheckedOemDot('no'), 1, expected.switchOffNo);
    await page.checkElementCount(page.selectedOemDots, 1, expected.switchOffNo);
    await page.checkCheckbox(corrections, { not: true }, expectedResult);
  }
}
