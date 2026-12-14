import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLIC_DISABLES_DRAFT as data } from '../testdata/ecuProfilePublicDisablesDraft.js';
import { EcuProfileOemToggleCorrectionsPage } from './EcuProfileOemToggleCorrectionsPage.w5.js';

type PublicDisablesDraftFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublicDisablesDraftFixtures.js').test>[2]
>[0];

/**
 * Шаг "6. Create as" визарда "Add ECU Profile" с ECM-файлом "AAT-REAL ECMTCM 1"
 * и подготовка кейса AA-900420-001 (выбор "PUBLIC PROFILE" отключает Draft и "Open in Editor").
 */
export class EcuProfilePublicDisablesDraftPage extends EcuProfileOemToggleCorrectionsPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionStarted = false;

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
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
   * Нажимает "Next" визарда и дожидается заголовка следующего шага.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(title: RegExp): Promise<void> {
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, title);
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
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openNextWizardStep(titles.upload);
    await this.selectBinaryFile('ecm');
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
    if (!this.sessionStarted || this.page.isClosed()) return;
    if (!(await this.wizardCloseButton.count())) return;
    await this.click(this.wizardCloseButton);
    await this.waitFor(this.activeStep, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, визард на шаге "6. Create as"
   * с выбранным "DRAFT PROFILE" и включённым "Open in Editor".
   */
  async preparePublicDisablesDraftCase(): Promise<void> {
    await this.logIn();
    this.sessionStarted = true;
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
