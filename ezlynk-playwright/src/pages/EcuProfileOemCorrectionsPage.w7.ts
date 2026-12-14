import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OEM_CORRECTIONS as data } from '../testdata/ecuProfileOemCorrections.js';
import { EcuProfileProprietaryPage } from './EcuProfileProprietaryPage.w7.js';

type OemCorrectionsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemCorrectionsFixtures.w7.js').test>[2]
>[0];

type FileKind = 'ecm' | 'tcm';

type OemAnswer = keyof typeof data.oemAnswers;

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Шаг "3. Upload binary files" визарда "Add ECU Profile" с ECM- и TCM-файлами "AAT-REAL ECMTCM 1"
 * и подготовка кейса AA-900412-001 (вопрос "Is this file OEM?" и "Perform file corrections").
 */
export class EcuProfileOemCorrectionsPage extends EcuProfileProprietaryPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

  /**
   * Находит вариант ответа поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @param answer Ответ: Yes или No.
   * @returns Локатор переключателя.
   */
  getOemRadio(kind: FileKind, answer: OemAnswer): Locator {
    return this.getUploadBlock(kind)
      .locator('.oem app-radio')
      .filter({ hasText: data.oemAnswers[answer] });
  }

  /**
   * Находит выбранные варианты поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор отмеченных точек переключателей.
   */
  getSelectedOemDots(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio .dot.checked');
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
   * Скачивает ECM- и TCM-файлы со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveCaseFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openRoute(data.routes.publicFolder);
    const id = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/files`);
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
  }

  /**
   * Открывает визард для Cal ID кейса, вводит имя профиля и загружает ECM- и TCM-файлы на шаге 3.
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
    await this.selectBinaryFile('tcm');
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
   * Выполняет Preconditions: вход, скачивание файлов, визард на шаге "3. Upload binary files" с обоими файлами.
   */
  async prepareOemCorrectionsCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.saveCaseFiles();
    await this.openCaseUploadStep();
  }

  /**
   * Выполняет Cleanup: закрывает визард без создания профиля и удаляет скачанные файлы.
   */
  async cleanUpOemCorrectionsCase(): Promise<void> {
    await cleanUpAll([() => this.closeWizardIfOpen(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900412-001: "Yes" оставляет "Perform file corrections" выключенным, "No" включает его.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOemCorrections({
    oemCorrectionsPage: page,
    expectedResult,
  }: OemCorrectionsFixtures): Promise<void> {
    const { expected } = data;

    // 1.1, до выбора: ни одного ответа OEM, оба переключателя выключены.
    for (const kind of ['ecm', 'tcm'] as const) {
      await page.checkVisibility(page.getOemRadio(kind, 'yes'), expected.ecmYes);
      await page.checkVisibility(page.getOemRadio(kind, 'no'), expected.ecmYes);
      await page.checkElementCount(page.getSelectedOemDots(kind), 0, expected.ecmYes);
      await page.checkCheckbox(page.getCorrectionsSwitch(kind), { not: true }, expected.ecmYes);
    }

    // Шаг 1: "Yes" для ECM.
    await page.click(page.getOemRadio('ecm', 'yes').locator('label'));
    await page.checkClass(
      page.getOemRadio('ecm', 'yes').locator('.dot'),
      /\bchecked\b/,
      expected.ecmYes,
    );
    await page.checkElementCount(page.getSelectedOemDots('ecm'), 1, expected.ecmYes);
    await page.checkCheckbox(page.getCorrectionsSwitch('ecm'), { not: true }, expected.ecmYes);

    // Шаг 2: "No" для TCM.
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
