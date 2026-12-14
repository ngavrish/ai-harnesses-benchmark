import type { Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OEM_NOT_EDITABLE as data } from '../testdata/ecuProfileOemNotEditable.js';
import { ECU_PROFILE_PROPRIETARY } from '../testdata/ecuProfileProprietary.js';
import { EcuProfileModuleBadgesPage } from './EcuProfileModuleBadgesPage.js';

type OemNotEditableFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOemNotEditableFixtures.js').test>[2]
>[0];

type FileKind = keyof typeof ECU_PROFILE_PROPRIETARY.files;

const { stepTitles } = ECU_PROFILE_PROPRIETARY;

/**
 * Плашка "NOT EDITABLE" OEM-профиля в папке Cal ID и подготовка кейса AA-900277-001:
 * OEM-профиль из ECM- и TCM-файлов "AAT-REAL ECMTCM 1", созданный через "Add ECU Profile".
 */
export class EcuProfileOemNotEditablePage extends EcuProfileModuleBadgesPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private oemSessionReady = false;
  /** Идентификатор OEM-профиля, созданного тестом. */
  private createdOemId: number | undefined;

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   * @returns Локатор переключателя.
   */
  getOemYesRadio(kind: FileKind): Locator {
    return this.getUploadBlock(kind).locator('.oem app-radio').filter({ hasText: data.oemYes });
  }

  /**
   * Находит плашки модулей "ECM"/"TCM" под названием профиля.
   * @param name Имя ECU-профиля.
   * @returns Локатор плашек модулей.
   */
  getModuleBadges(name: string): Locator {
    return this.getBadges(name).filter({ hasText: data.badgeTexts.module });
  }

  /**
   * Удаляет OEM-профиль, созданный тестом, по его id с вкладки INFO.
   */
  async deleteOemProfiles(): Promise<void> {
    if (!this.oemSessionReady || this.createdOemId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.createdOemId);
    this.createdOemId = undefined;
  }

  /**
   * Отмечает "Yes" в поле "Is this file OEM?" блока загрузки.
   * @param kind Тип файла: ECM или TCM.
   */
  async selectOemYes(kind: FileKind): Promise<void> {
    await this.click(this.getOemYesRadio(kind).locator('label'));
    await this.checkClass(this.getOemYesRadio(kind).locator('.dot'), /\bchecked\b/);
  }

  /**
   * Создаёт OEM-профиль "AA-900277 OEM" через "Add ECU Profile" строки Cal ID кейса.
   * При двух OEM-файлах стенд может не показывать шаг "Create as": тогда "Create" — на шаге "Add details".
   */
  async createOemProfile(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.hover(this.addProfileButton);
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.profileName);
    await this.checkValue(nameInput, data.profileName);
    await this.openNextWizardStep(stepTitles.upload);
    await this.selectBinaryFile('ecm');
    await this.selectBinaryFile('tcm');
    await this.selectOemYes('ecm');
    await this.selectOemYes('tcm');
    await this.openNextWizardStep(data.stepTitles.details);
    const createButton = this.getActiveButton('Create');
    await this.waitFor(createButton.or(this.getActiveButton('Next')));
    if ((await createButton.count()) === 0) {
      await this.openNextWizardStep(data.stepTitles.createAs);
      await this.click(this.publicProfileRadio.locator('label'));
      await this.checkClass(this.publicProfileRadio.locator('.dot'), /\bchecked\b/);
      if (await this.openInEditorBox.locator('.icon.checked').count())
        await this.click(this.openInEditorBox);
      await this.checkElementCount(this.openInEditorBox.locator('.icon.checked'), 0);
    }
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.clickSettledButton(createButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    this.createdOemId = ((await response.json()) as { id: number }).id;
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, скачивание ECM- и TCM-файлов,
   * создание OEM-профиля и открытие страницы PUBLIC-папки Cal ID.
   */
  async prepareOemNotEditableCase(): Promise<void> {
    await this.logIn();
    this.oemSessionReady = true;
    await this.deleteOemProfiles();
    await this.saveSourceFiles();
    await this.createOemProfile();
    // После "Create" открывается INFO профиля; стартовая страница кейса — папка Cal ID.
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}`);
    await this.scrollToListRow(this.getProfileRow(data.profileName));
    await this.waitFor(this.getProfileRow(data.profileName));
  }

  /**
   * Выполняет Cleanup: удаляет OEM-профиль и скачанные файлы.
   */
  async cleanUpOemNotEditableCase(): Promise<void> {
    await cleanUpAll([() => this.deleteOemProfiles(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Сценарий AA-900277-001: OEM-профиль показывает плашку "NOT EDITABLE" и не показывает плашки модулей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOemNotEditableBadge({
    oemNotEditablePage: page,
    expectedResult,
  }: OemNotEditableFixtures): Promise<void> {
    // Шаг 1: OEM-профиль "AA-900277 OEM" в таблице.
    await page.checkVisibility(page.getProfileRow(data.profileName));
    await page.checkText(
      page.getBadges(data.profileName).filter({ hasText: data.badgeTexts.notEditable }),
      data.badgeTexts.notEditable,
      data.expected.notEditable,
    );
    await page.checkElementCount(
      page.getModuleBadges(data.profileName),
      0,
      data.expected.noModules,
    );
    await page.checkText(
      page.getBadgesContainer(data.profileName),
      data.badgeTexts.notEditable,
      expectedResult,
    );
  }
}
