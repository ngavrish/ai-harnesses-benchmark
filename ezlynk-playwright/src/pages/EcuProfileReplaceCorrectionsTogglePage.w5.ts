import { test, type Download, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_REPLACE_CORRECTIONS_TOGGLE as data } from '../testdata/ecuProfileReplaceCorrectionsToggle.w5.js';
import { EcuProfileFilesCorrectionsPage } from './EcuProfileFilesCorrectionsPage.w5.js';

type ReplaceCorrectionsToggleFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceCorrectionsToggleFixtures.w5.js').test>[2]
>[0];

type FileKind = keyof typeof data.files;

type OemAnswer = keyof typeof data.oemAnswers;

/**
 * Шаг "2. Upload binary files" визарда "Replace profile" ("Create a new profile") профиля
 * "AAT-REAL ECMTCM 1" и подготовка кейса AA-900521-001. Данные читаются только с экрана
 * и из ответов стенда на действия в UI.
 */
export class EcuProfileReplaceCorrectionsTogglePage extends EcuProfileFilesCorrectionsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private signedIn = false;

  /** ECM- и TCM-файлы, скачанные с вкладки файлов профиля "AAT-REAL ECMTCM 1". */
  private readonly sourceFiles = new Map<FileKind, Download>();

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
   * Находит блок загрузки файла шага "2. Upload binary files".
   * @param kind Блок: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: FileKind): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', {
        hasText: data.files[kind].uploadBlock,
      }),
    });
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
   * Находит поле чекбокса переключателя "Perform file corrections" блока загрузки.
   * @param kind Блок: ECM или TCM.
   * @returns Локатор поля чекбокса.
   */
  getCorrectionsSwitch(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator(
      'app-round-switch[formcontrolname="performFileCorrections"] input[type="checkbox"]',
    );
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
   * Скачивает файл блока "<KIND> CALIBRATION FILE" вкладки файлов профиля с паролем {{TEST_PASSWORD}}.
   * Если стенд не успел отдать файл и показал "REQUEST NOT COMPLETED", окно закрывается "OK",
   * вкладка открывается заново и скачивание повторяется.
   * @param kind Тип файла: ECM или TCM.
   * @param id Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async saveSourceFile(kind: FileKind, id: number): Promise<void> {
    const file = data.files[kind];
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: file.calibrationBlock }),
    });
    let download: Download | undefined;
    for (let attempt = 1; !download; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
      await this.click(block.locator('.download-link'));
      await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
      const started = this.confirmDownload(data.api.passwordSecret, data.fileTransferTimeoutMs);
      started.catch(() => undefined);
      const failed = this.requestNotCompletedModal
        .waitFor({ timeout: data.fileTransferTimeoutMs })
        .then(() => undefined);
      failed.catch(() => undefined);
      download =
        await test.step(`Дождаться скачивания [файл=${file.name}, попытка=${attempt}]`, () =>
          Promise.race([started, failed]));
      if (download) break;
      if (attempt >= data.downloadAttempts)
        throw new Error(`Стенд не отдал ${file.name} за ${attempt} попытки`);
      const okButton = this.requestNotCompletedModal.locator('app-button');
      await this.click(okButton.filter({ hasText: /^\s*OK\s*$/ }));
      await this.waitFor(this.requestNotCompletedModal, 'detached');
    }
    this.sourceFiles.set(kind, download);
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${file.name.replace(/\./g, '\\.')}$`),
      `имя скачанного ${kind}-файла`,
    );
  }

  /**
   * Находит профиль "AAT-REAL ECMTCM 1" прокруткой списка PUBLIC и скачивает его ECM- и TCM-файлы.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1" из test-id его строки.
   */
  async saveCaseSourceFiles(): Promise<number> {
    await this.restoreAccountPasswordMethod();
    const id = await this.readSourceProfileId();
    await this.saveSourceFile('ecm', id);
    await this.saveSourceFile('tcm', id);
    return id;
  }

  /**
   * Выбирает скачанный файл в блоке загрузки и дожидается проверки файла стендом и вопроса "Is this file OEM?".
   * @param kind Тип файла: ECM или TCM.
   */
  async selectBinaryFile(kind: FileKind): Promise<void> {
    const file = data.files[kind];
    const download = this.sourceFiles.get(kind);
    if (!download) throw new Error(`Файл ${file.name} не скачан`);
    const buffer = await readFile(await download.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    chooser.catch(() => undefined);
    const validated = this.startAppResponseWait(undefined, file.validatePath);
    await this.click(this.getUploadBlock(kind).locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${file.name}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: file.name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
    await this.waitFor(this.getOemRadio(kind, 'no'));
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
   * Кейс ничего не создаёт на стенде, поэтому удалять там нечего.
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
