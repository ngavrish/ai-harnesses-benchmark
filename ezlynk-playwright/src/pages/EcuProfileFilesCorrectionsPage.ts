import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_FILES_CORRECTIONS as data } from '../testdata/ecuProfileFilesCorrections.js';
import { EcuProfileOemToggleCorrectionsPage } from './EcuProfileOemToggleCorrectionsPage.w5.js';

type FilesCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileFilesCorrectionsFixtures.js').test>[2]
>[0];

/**
 * Вкладка "BINARIES & CONFIGURATIONS" собственного draft-профиля и подготовка кейса AA-900346-001:
 * профиль из ECM-файла "AAT-REAL ECMTCM 1" с выключенным "Perform file corrections".
 */
export class EcuProfileFilesCorrectionsPage extends EcuProfileOemToggleCorrectionsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionStarted = false;

  /** Id профиля, созданного в Preconditions; Cleanup удаляет только его. */
  private createdProfileId: number | undefined;

  /**
   * Находит пункт "Perform file corrections" блока "ECM CALIBRATION FILE" вкладки файлов.
   * @returns Локатор пары подпись–переключатель.
   */
  get filesCorrectionsItem(): Locator {
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    return block.locator('app-pair.file-corrections__item').filter({
      has: this.page.locator('app-pair-key', { hasText: data.correctionsLabel }),
    });
  }

  /**
   * Находит ползунок "Perform file corrections" вкладки файлов, по которому кликает пользователь.
   * @returns Локатор ползунка.
   */
  get filesCorrectionsSlider(): Locator {
    return this.filesCorrectionsItem.locator('app-round-switch .slider');
  }

  /**
   * Находит поле чекбокса "Perform file corrections" вкладки файлов.
   * @returns Локатор поля чекбокса.
   */
  get filesCorrectionsCheckbox(): Locator {
    return this.filesCorrectionsItem.locator('app-round-switch input[type="checkbox"]');
  }

  /**
   * Нажимает "Next" визарда и дожидается заголовка следующего шага.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(title: RegExp): Promise<void> {
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Создаёт собственный draft-профиль из ECM-файла: "No" в "Is this file OEM?",
   * выключенный "Perform file corrections", "No configuration", без открытия редактора.
   */
  async createCaseProfile(): Promise<void> {
    const titles = data.stepTitles;
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(titles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openNextWizardStep(titles.upload);
    await this.selectBinaryFile('ecm');
    await this.click(this.getEcmOemRadio('no').locator('label'));
    await this.waitFor(this.getCheckedOemDot('no'));
    // "No" включает переключатель автоматически; по данным кейса он должен быть выключен.
    await this.checkCheckbox(this.getCorrectionsSwitch('ecm'));
    await this.click(this.correctionsSlider);
    await this.checkCheckbox(this.getCorrectionsSwitch('ecm'), { not: true });
    await this.openNextWizardStep(titles.configuration);
    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.openNextWizardStep(titles.details);
    await this.openNextWizardStep(titles.createAs);
    await this.waitFor(this.openInEditorBox.locator('.icon'));
    if (await this.openInEditorBox.locator('.icon.checked').count())
      await this.click(this.openInEditorBox);
    await this.checkElementCount(this.openInEditorBox.locator('.icon.checked'), 0);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.clickSettledButton(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.createdProfileId = id;
    await this.checkUrl(this.page, new RegExp(`${data.routes.draftFolder}/profile/${id}/info`));
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" созданного профиля.
   */
  async openCaseFilesTab(): Promise<void> {
    const id = this.createdProfileId;
    if (id === undefined) throw new Error('Профиль кейса не создан');
    await this.openRoute(`${data.routes.draftFolder}/profile/${id}/files`);
    await this.checkText(this.activeProfileTab, data.filesTab);
    await this.waitFor(this.filesCorrectionsSlider);
  }

  /**
   * Удаляет профиль, созданный в Preconditions, если он был создан.
   */
  async deleteCaseProfile(): Promise<void> {
    const id = this.createdProfileId;
    if (!this.sessionStarted || id === undefined || this.page.isClosed()) return;
    await this.deleteProfileFromInfo('draft', id);
    this.createdProfileId = undefined;
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, создание собственного профиля
   * с выключенным "Perform file corrections" и открытие его вкладки "BINARIES & CONFIGURATIONS".
   */
  async prepareFilesCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.sessionStarted = true;
    await this.saveCaseEcmFile();
    await this.createCaseProfile();
    await this.openCaseFilesTab();
    await this.checkCheckbox(this.filesCorrectionsCheckbox, { not: true });
  }

  /**
   * Выполняет Cleanup: удаляет профиль, созданный в Preconditions, и скачанный файл.
   */
  async cleanUpFilesCorrectionsCase(): Promise<void> {
    await cleanUpAll([() => this.deleteCaseProfile(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900346-001: "Perform file corrections" показывает установленное и снятое состояние.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCorrectionsKeepState({
    filesCorrectionsPage: page,
    expectedResult,
  }: FilesCorrectionsFixtures): Promise<void> {
    // Шаг 1: установить "Perform file corrections".
    await page.click(page.filesCorrectionsSlider);
    await page.checkCheckbox(page.filesCorrectionsCheckbox, {}, data.expected.switchOn);

    // Шаг 2: снять "Perform file corrections".
    await page.click(page.filesCorrectionsSlider);
    await page.checkCheckbox(page.filesCorrectionsCheckbox, { not: true }, expectedResult);
  }
}
