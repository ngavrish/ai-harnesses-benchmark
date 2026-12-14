import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE_CORRECTIONS_TOGGLE as data } from '../testdata/ecuProfileReplaceCorrectionsToggle.js';
import { EcuProfileProprietaryPage } from './EcuProfileProprietaryPage.w5.js';

type ReplaceCorrectionsToggleFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceCorrectionsToggleFixtures.js').test>[2]
>[0];

type FileKind = 'ecm' | 'tcm';

type OemAnswer = keyof typeof data.oemAnswers;

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Шаг "2. Upload binary files" визарда "Replace profile" ("Create a new profile") профиля
 * "AAT-REAL ECMTCM 1" и подготовка кейса AA-900521-001.
 */
export class EcuProfileReplaceCorrectionsTogglePage extends EcuProfileProprietaryPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private signedIn = false;

  /**
   * Находит видимый шаг визарда замены профиля; на него опираются локаторы блоков загрузки.
   * @returns Локатор активного шага.
   */
  override get activeStep(): Locator {
    return this.page.locator(
      'app-replace-ecu-profile-wizard app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит отметку тоггла "Create a new profile" шага "1. Choose replacement option".
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит вариант ответа поля "Is this file OEM?" блока загрузки.
   * @param kind Блок: ECM или TCM.
   * @param answer Ответ: Yes или No.
   * @returns Локатор переключателя.
   */
  getOemRadio(kind: FileKind, answer: OemAnswer): Locator {
    return this.getUploadBlock(kind)
      .locator('.oem app-radio')
      .filter({ hasText: data.oemAnswers[answer] });
  }

  /**
   * Находит отмеченную точку варианта ответа "Is this file OEM?" блока загрузки.
   * @param kind Блок: ECM или TCM.
   * @param answer Ответ: Yes или No.
   * @returns Локатор отмеченной точки.
   */
  getCheckedOemDot(kind: FileKind, answer: OemAnswer): Locator {
    return this.getOemRadio(kind, answer).locator('.dot.checked');
  }

  /**
   * Находит все отмеченные варианты поля "Is this file OEM?" блока загрузки.
   * @param kind Блок: ECM или TCM.
   * @returns Локатор отмеченных точек.
   */
  getSelectedOemDots(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio .dot.checked');
  }

  /**
   * Находит ползунок переключателя "Perform file corrections" блока загрузки.
   * @param kind Блок: ECM или TCM.
   * @returns Локатор ползунка, по которому кликает пользователь.
   */
  getCorrectionsSlider(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator(
      'app-round-switch[formcontrolname="performFileCorrections"] .slider',
    );
  }

  /**
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get replaceWizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

  /**
   * Находит id профиля "AAT-REAL ECMTCM 1" в полном списке корня PUBLIC через API стенда.
   * @returns Идентификатор профиля.
   */
  async findCaseSourceProfileId(): Promise<number> {
    const path = data.api.publicProfiles;
    const body = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        let status = 0;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const response = await fetch(url);
          if (response.ok) return (await response.json()) as ProfileListBody;
          status = response.status;
          if (status < 500) break;
        }
        throw new Error(`Список профилей: HTTP ${status}`);
      }, path));
    const source = (body.profiles ?? []).find((item) => item.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    return source.id;
  }

  /**
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" и открывает вкладку INFO профиля.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async saveCaseSourceFiles(): Promise<number> {
    await this.restoreAccountPasswordMethod();
    await this.openRoute(data.routes.publicFolder);
    const id = await this.findCaseSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
    return id;
  }

  /**
   * Открывает визард замены с "Create a new profile", загружает оба файла и отвечает на "Is this file OEM?".
   * @param id Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async openReplaceUploadStep(id: number): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.replace));
    await this.checkText(this.activeTitle, data.stepTitles.option);
    await this.checkClass(this.creatingToggleDot, /\bchecked\b/);
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.selectBinaryFile('tcm');
    await this.click(this.getOemRadio('ecm', 'yes').locator('label'));
    await this.waitFor(this.getCheckedOemDot('ecm', 'yes'));
    await this.click(this.getOemRadio('tcm', 'no').locator('label'));
    await this.waitFor(this.getCheckedOemDot('tcm', 'no'));
  }

  /**
   * Закрывает визард замены крестиком без подтверждения замены, если он открыт.
   */
  async closeReplaceWizardIfOpen(): Promise<void> {
    if (!this.signedIn || this.page.isClosed()) return;
    if (!(await this.replaceWizardCloseButton.count())) return;
    await this.click(this.replaceWizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход, скачивание файлов, визард замены на шаге "2. Upload binary files"
   * с обоими файлами, ECM "Yes" и TCM "No".
   */
  async prepareReplaceCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.signedIn = true;
    const id = await this.saveCaseSourceFiles();
    await this.openReplaceUploadStep(id);
  }

  /**
   * Выполняет Cleanup: закрывает визард без замены и удаляет скачанные файлы.
   */
  async cleanUpReplaceCorrectionsCase(): Promise<void> {
    await cleanUpAll([() => this.closeReplaceWizardIfOpen(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900521-001: "Perform file corrections" переключается независимо от OEM-значения.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceCorrectionsToggle({
    replaceCorrectionsPage: page,
    expectedResult,
  }: ReplaceCorrectionsToggleFixtures): Promise<void> {
    const { expected } = data;
    const ecmSwitch = page.getCorrectionsSwitch('ecm');
    const tcmSwitch = page.getCorrectionsSwitch('tcm');

    // Шаг 1: включить "Perform file corrections" в блоке ECM.
    await page.click(page.getCorrectionsSlider('ecm'));
    await page.checkCheckbox(ecmSwitch, {}, expected.ecmOn);
    await page.checkElementCount(page.getCheckedOemDot('ecm', 'yes'), 1, expected.ecmOn);
    await page.checkElementCount(page.getSelectedOemDots('ecm'), 1, expected.ecmOn);

    // Шаг 2: выключить "Perform file corrections" в блоке TCM.
    await page.click(page.getCorrectionsSlider('tcm'));
    await page.checkCheckbox(tcmSwitch, { not: true }, expected.tcmOff);
    await page.checkElementCount(page.getCheckedOemDot('tcm', 'no'), 1, expected.tcmOff);
    await page.checkElementCount(page.getSelectedOemDots('tcm'), 1, expected.tcmOff);

    // Шаг 3: снова включить "Perform file corrections" в блоке TCM.
    await page.click(page.getCorrectionsSlider('tcm'));
    await page.checkCheckbox(tcmSwitch, {}, expectedResult);
  }
}
