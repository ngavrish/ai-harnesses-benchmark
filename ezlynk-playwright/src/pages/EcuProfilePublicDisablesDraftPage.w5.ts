import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLIC_DISABLES_DRAFT as data } from '../testdata/ecuProfilePublicDisablesDraft.w5.js';
import { EcuProfileFilesCorrectionsPage } from './EcuProfileFilesCorrectionsPage.w5.js';

type PublicDisablesDraftFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicDisablesDraftFixtures.w5.js').test>[2]
>[0];

type OemAnswer = keyof typeof data.oemAnswers;

/**
 * Шаг "6. Create as" визарда "Add ECU Profile" с ECM-файлом "AAT-REAL ECMTCM 1"
 * и подготовка кейса AA-900420-001 (выбор "PUBLIC PROFILE" отключает Draft и "Open in Editor").
 * Профиль-источник ищется прокруткой списка PUBLIC, файл скачивается и загружается через UI;
 * профиль в визарде не создаётся.
 */
export class EcuProfilePublicDisablesDraftPage extends EcuProfileFilesCorrectionsPage {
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
   * Находит крестик закрытия визарда на видимом шаге.
   * @returns Локатор кнопки закрытия.
   */
  get wizardCloseButton(): Locator {
    return this.activeStep.locator('app-modal-close-button');
  }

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
   * Находит отмеченную точку переключателя шага "6. Create as".
   * @param radio Переключатель "DRAFT PROFILE" или "PUBLIC PROFILE".
   * @returns Локатор отмеченной точки.
   */
  getCheckedDot(radio: Locator): Locator {
    return radio.locator('.dot.checked');
  }

  /**
   * Находит галочку установленного чекбокса "Open in Editor".
   * @returns Локатор отмеченной иконки чекбокса.
   */
  get openInEditorCheckedIcon(): Locator {
    return this.openInEditorBox.locator('.icon.checked');
  }

  /**
   * Открывает визард для Cal ID кейса и проходит шаги 1–5 до "6. Create as": имя профиля,
   * ECM-файл с ответом "No" на "Is this file OEM?", "No configuration".
   */
  async openCaseCreateAsStep(): Promise<void> {
    const titles = data.stepTitles;
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(titles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    const profileName = data.profileName;
    await this.fill(nameInput, profileName);
    await this.checkValue(nameInput, profileName);
    await this.openNextWizardStep(titles.upload);
    await this.selectEcmFile();
    await this.click(this.getEcmOemRadio('no').locator('label'));
    await this.waitFor(this.getCheckedOemDot('no'));
    await this.openNextWizardStep(titles.configuration);
    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.openNextWizardStep(titles.details);
    await this.openNextWizardStep(titles.createAs);
  }

  /**
   * Приводит шаг "6. Create as" к данным кейса: выбран "DRAFT PROFILE", включён "Open in Editor".
   */
  async selectCaseCreateAsData(): Promise<void> {
    await this.waitFor(this.openInEditorBox.locator('.icon'));
    if (!(await this.getCheckedDot(this.draftProfileRadio).count()))
      await this.click(this.draftProfileRadio.locator('label'));
    await this.checkElementCount(this.getCheckedDot(this.draftProfileRadio), 1);
    if (!(await this.openInEditorCheckedIcon.count())) await this.click(this.openInEditorBox);
    await this.checkElementCount(this.openInEditorCheckedIcon, 1);
  }

  /**
   * Закрывает визард крестиком без создания профиля, если вход выполнен и визард открыт.
   */
  async closeCaseWizard(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла (источник ищется прокруткой
   * списка PUBLIC), визард на шаге "6. Create as" с выбранным "DRAFT PROFILE" и включённым "Open in Editor".
   */
  async preparePublicDisablesDraftCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.saveCaseEcmFile();
    await this.openCaseCreateAsStep();
    await this.selectCaseCreateAsData();
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанный файл.
   */
  async cleanUpPublicDisablesDraftCase(): Promise<void> {
    await cleanUpAll([() => this.closeCaseWizard(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900420-001: "PUBLIC PROFILE" выбирается, "DRAFT PROFILE" и "Open in Editor" отключаются.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublicDisablesDraft({
    publicDisablesDraftPage: page,
    expectedResult,
  }: PublicDisablesDraftFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: нажать тоггл "PUBLIC PROFILE".
    await page.click(page.publicProfileRadio.locator('label'));
    await page.checkElementCount(
      page.getCheckedDot(page.publicProfileRadio),
      1,
      expected.publicSelected,
    );
    await page.checkElementCount(
      page.getCheckedDot(page.draftProfileRadio),
      0,
      expected.publicSelected,
    );
    await page.checkElementCount(page.openInEditorCheckedIcon, 0, expectedResult);
  }
}
