import type { Locator } from '@playwright/test';
import { ECU_PROFILE_MODULE_BADGES as data } from '../testdata/ecuProfileModuleBadges.js';
import { ECU_PROFILE_PROPRIETARY } from '../testdata/ecuProfileProprietary.js';
import { EcuProfileProprietaryPage } from './EcuProfileProprietaryPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ModuleBadgesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileModuleBadgesFixtures.js').test>[2]
>[0];

const { stepTitles } = ECU_PROFILE_PROPRIETARY;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Плашки модулей "ECM"/"TCM" в строках профилей папки Cal ID и подготовка кейса AA-900276-001:
 * TCM-only профиль, созданный через "+ New" → "Create ECU Profile" из TCM-файла "AAT-REAL ECMTCM 1".
 */
export class EcuProfileModuleBadgesPage extends EcuProfileProprietaryPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private loggedIn = false;

  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create ECU Profile" открытого дропдауна "+ New".
   * @returns Локатор опции.
   */
  get createProfileOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(data.newOptions.createProfile) });
  }

  /**
   * Находит блок плашек под названием профиля в его строке.
   * @param name Имя ECU-профиля.
   * @returns Локатор блока плашек.
   */
  getBadgesContainer(name: string): Locator {
    return this.getProfileRow(name).locator('.profile-name-container .badges-container');
  }

  /**
   * Находит плашки под названием профиля в его строке.
   * @param name Имя ECU-профиля.
   * @returns Локатор плашек.
   */
  getBadges(name: string): Locator {
    return this.getBadgesContainer(name).locator('app-badge');
  }

  /**
   * Удаляет TCM-only профили этого варианта из PUBLIC-папки Cal ID через 3dot → "Delete".
   */
  async deleteTcmOnlyProfiles(): Promise<void> {
    if (!this.loggedIn) return;
    let { profiles = [] } = await this.openFolder('public');
    while (profiles.some((profile) => profile.name === data.tcmOnlyProfileName)) {
      await this.deleteProfileRow(this.getProfileRow(data.tcmOnlyProfileName).first());
      ({ profiles = [] } = await this.openFolder('public'));
    }
  }

  /**
   * Скачивает TCM-файл со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveTcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const source = findSeededProfile(data.ecmTcmProfileName);
    if (!source) throw new Error(`Нет профиля ${data.ecmTcmProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
    await this.saveSourceFile('tcm');
  }

  /**
   * Нажимает "Next" видимого шага визарда и дожидается следующего шага.
   * @param title Заголовок следующего шага.
   */
  async openNextWizardStep(title: RegExp): Promise<void> {
    await this.clickSettledButton(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, title);
  }

  /**
   * Создаёт PUBLIC-профиль "AA-900276 TCM only" из скачанного TCM-файла через "+ New" → "Create ECU Profile".
   * Шаг "4. Select configuration" не пропускает "Next" без выбора, поэтому выбирается "No configuration".
   */
  async createTcmOnlyProfile(): Promise<void> {
    await this.openFolder('public');
    await this.trackMapConfigs();
    await this.click(this.newButton);
    await this.click(this.createProfileOption);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openNextWizardStep(stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.tcmOnlyProfileName);
    await this.checkValue(nameInput, data.tcmOnlyProfileName);
    await this.openNextWizardStep(stepTitles.upload);
    await this.selectBinaryFile('tcm');
    await this.click(this.getOemNoRadio('tcm').locator('label'));
    await this.checkClass(this.getOemNoRadio('tcm').locator('.dot'), /\bchecked\b/);
    await this.openNextWizardStep(stepTitles.configuration);
    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.openNextWizardStep(stepTitles.details);
    await this.openNextWizardStep(stepTitles.createAs);
    await this.click(this.publicProfileRadio.locator('label'));
    await this.checkClass(this.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    // Выбор PUBLIC сам снимает чекбокс; повторный клик отметил бы его снова.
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
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, скачивание TCM-файла, создание
   * TCM-only профиля и открытие страницы PUBLIC-папки Cal ID.
   */
  async prepareModuleBadgesCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteTcmOnlyProfiles();
    await this.saveTcmFile();
    await this.createTcmOnlyProfile();
    // После "Create" открывается INFO профиля; стартовая страница кейса — папка Cal ID.
    const { profiles = [] } = await this.openFolder('public');
    await this.checkContains(
      profiles.map((profile) => profile.name),
      data.tcmOnlyProfileName,
      'TCM-only профиль в PUBLIC-папке Cal ID',
    );
  }

  /**
   * Выполняет Cleanup: удаляет TCM-only профиль и скачанный файл.
   */
  async cleanUpModuleBadgesCase(): Promise<void> {
    await this.deleteTcmOnlyProfiles();
    await this.deleteDownloadedFiles();
  }

  /**
   * Сценарий AA-900276-001: плашки под названиями профилей соответствуют их бинарным модулям.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkModuleBadges({
    moduleBadgesPage: page,
    expectedResult,
  }: ModuleBadgesFixtures): Promise<void> {
    // Шаг 1: профиль "AAT-REAL ECM only".
    await page.checkVisibility(page.getProfileRow(data.ecmOnlyProfileName));
    await page.checkElementCount(page.getBadges(data.ecmOnlyProfileName), 1, data.expected.ecmOnly);
    await page.checkText(
      page.getBadgesContainer(data.ecmOnlyProfileName),
      data.badgeTexts.ecmOnly,
      data.expected.ecmOnly,
    );

    // Шаг 2: профиль "AA-900276 TCM only".
    await page.checkVisibility(page.getProfileRow(data.tcmOnlyProfileName));
    await page.checkElementCount(page.getBadges(data.tcmOnlyProfileName), 1, data.expected.tcmOnly);
    await page.checkText(
      page.getBadgesContainer(data.tcmOnlyProfileName),
      data.badgeTexts.tcmOnly,
      data.expected.tcmOnly,
    );

    // Шаг 3: профиль "AAT-REAL ECMTCM 1".
    await page.checkVisibility(page.getProfileRow(data.ecmTcmProfileName));
    const badges = page.getBadges(data.ecmTcmProfileName);
    await page.checkElementCount(badges, 2, data.expected.ecmAndTcm);
    await page.checkText(badges.nth(0), data.badges.ecm, data.expected.ecmAndTcm);
    await page.checkText(badges.nth(1), data.badges.tcm, data.expected.ecmAndTcm);
    await page.checkText(
      page.getBadgesContainer(data.ecmTcmProfileName),
      data.badgeTexts.ecmAndTcm,
      expectedResult,
    );
  }
}
