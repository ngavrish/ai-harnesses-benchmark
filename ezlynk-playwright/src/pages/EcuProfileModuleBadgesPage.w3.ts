import { test, type Download, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ECU_PROFILE_MODULE_BADGES as data } from '../testdata/ecuProfileModuleBadges.w3.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ModuleBadgesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileModuleBadgesFixtures.w3.js').test>[2]
>[0];

/** Плашки "ECM"/"TCM" строк ECU-профилей папки Cal ID PUBLIC и подготовка кейса AA-900276-001. */
export class EcuProfileModuleBadgesPage extends EcuProfileCreationPage {
  protected tcmDownload: Download | undefined;

  private tcmOnlyId: number | undefined;

  /**
   * Находит кнопку "+ New" страницы папки Cal ID.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create ECU Profile" открытого дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get createProfileOption(): Locator {
    return this.newButton
      .locator('app-context-menu-item')
      .filter({ hasText: data.createProfileOption });
  }

  /**
   * Находит блок загрузки "TCM BINARY FILE" шага "3. Upload binary files".
   * @returns Локатор блока загрузки.
   */
  get tcmUploadBlock(): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.tcmFile.uploadBlock }),
    });
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" блока TCM.
   * @returns Локатор переключателя.
   */
  get tcmOemNoRadio(): Locator {
    return this.tcmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemNo });
  }

  /**
   * Находит строку созданного профиля только с TCM-файлом.
   * @returns Локатор строки таблицы.
   */
  get tcmOnlyRow(): Locator {
    if (this.tcmOnlyId === undefined) throw new Error(`Профиль ${data.profileName} не создан`);
    return this.getProfileRowById(this.tcmOnlyId);
  }

  /**
   * Находит плашки модулей под названием профиля в строке.
   * @param row Строка профиля.
   * @param module Модуль плашки: ECM или TCM.
   * @returns Локатор плашек с текстом модуля.
   */
  getModuleBadges(row: Locator, module: keyof typeof data.badges): Locator {
    return this.getAllBadges(row).filter({ hasText: data.badges[module] });
  }

  /**
   * Находит все плашки под названием профиля в строке.
   * @param row Строка профиля.
   * @returns Локатор всех плашек строки.
   */
  getAllBadges(row: Locator): Locator {
    return row.locator('.badges-container app-badge');
  }

  /**
   * Скачивает TCM-файл со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveTcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.tcmFile.calibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    this.tcmDownload = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      this.tcmDownload.suggestedFilename(),
      new RegExp(`${data.tcmFile.name.replace(/\./g, '\\.')}$`),
      'имя скачанного TCM-файла',
    );
  }

  /**
   * Выбирает скачанный TCM-файл в блоке загрузки, дожидается проверки стендом и отвечает "No" на "Is this file OEM?".
   */
  async selectTcmFile(): Promise<void> {
    if (!this.tcmDownload) throw new Error(`Файл ${data.tcmFile.name} не скачан`);
    const buffer = await readFile(await this.tcmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.listTimeoutMs });
    const validated = this.startSlowResponseWait(
      data.api.validateTcm,
      (response) => new URL(response.url()).pathname === data.api.validateTcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.tcmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.tcmFile.name}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.tcmFile.name, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка TCM-файла принята стендом');
    await this.click(this.tcmOemNoRadio.locator('label'));
    await this.checkClass(this.tcmOemNoRadio.locator('.dot'), /\bchecked\b/);
  }

  /**
   * Создаёт public-профиль только с TCM-файлом через "+ New" → "Create ECU Profile" и запоминает его id.
   */
  async createTcmOnlyProfile(): Promise<void> {
    await this.openFolder('public');
    await this.waitFor(this.newButton);
    await this.trackMapConfigs();
    await this.click(this.newButton);
    await this.click(this.createProfileOption);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    await this.fill(this.activeStep.locator('input[formcontrolname="name"]'), data.profileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectTcmFile();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.configuration);
    // Шаг 4 игнорирует "Next" без выбора: у профиля только с TCM один пункт "No configuration".
    await this.checkElementCount(this.noConfigurationItem, 1);
    await this.click(this.noConfigurationItem);
    await this.checkClass(this.noConfigurationItem, /\bcheck\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.details);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.createAs);
    await this.click(this.publicProfileRadio.locator('label'));
    await this.checkClass(this.publicProfileRadio.locator('.dot'), /\bchecked\b/);
    // Выбор PUBLIC сам снимает чекбокс; иконка рисуется позже заголовка шага.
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
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    this.tcmOnlyId = ((await response.json()) as { id: number }).id;
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.publicFolder}/profile/${this.tcmOnlyId}/info`),
    );
  }

  /**
   * Удаляет профили "AA-900276 TCM only" этого варианта и повтора из PUBLIC и DRAFT папки Cal ID.
   */
  async deleteTcmOnlyProfiles(): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      let { profiles = [] } = await this.openFolder(folder);
      let leftover = profiles.find((profile) => profile.name === data.profileName);
      while (leftover) {
        await this.deleteProfileRow(this.getProfileRowById(leftover.id));
        ({ profiles = [] } = await this.openFolder(folder));
        leftover = profiles.find((profile) => profile.name === data.profileName);
      }
    }
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков, TCM-файл, профиль только с TCM, папка Cal ID PUBLIC.
   */
  async prepareModuleBadgesCase(): Promise<void> {
    await this.logIn();
    await this.deleteTcmOnlyProfiles();
    await this.saveTcmFile();
    await this.createTcmOnlyProfile();
    const { profiles = [] } = await this.openFolder('public');
    await this.checkContains(
      profiles.map((profile) => profile.id),
      this.tcmOnlyId,
      'созданный профиль в списке корневой папки PUBLIC',
    );
    await this.waitFor(this.tcmOnlyRow);
  }

  /**
   * Сценарий AA-900276-001: плашки строк трёх профилей папки Cal ID PUBLIC соответствуют их модулям.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkModuleBadges({
    moduleBadgesPage: page,
    expectedResult,
  }: ModuleBadgesFixtures): Promise<void> {
    // Шаг 1: профиль "AAT-REAL ECM only" — только плашка "ECM".
    const ecmOnlyRow = page.getProfileRow(data.ecmOnlyProfileName);
    await page.checkElementCount(ecmOnlyRow, 1, data.expected.ecmOnly);
    await page.checkElementCount(page.getModuleBadges(ecmOnlyRow, 'ecm'), 1, data.expected.ecmOnly);
    await page.checkElementCount(page.getModuleBadges(ecmOnlyRow, 'tcm'), 0, data.expected.ecmOnly);
    await page.checkElementCount(page.getAllBadges(ecmOnlyRow), 1, data.expected.ecmOnly);

    // Шаг 2: профиль "AA-900276 TCM only" — только плашка "TCM".
    await page.checkElementCount(page.tcmOnlyRow, 1, data.expected.tcmOnly);
    await page.checkText(
      page.tcmOnlyRow.locator('.profile-name-link'),
      data.profileName,
      data.expected.tcmOnly,
    );
    await page.checkElementCount(
      page.getModuleBadges(page.tcmOnlyRow, 'tcm'),
      1,
      data.expected.tcmOnly,
    );
    await page.checkElementCount(
      page.getModuleBadges(page.tcmOnlyRow, 'ecm'),
      0,
      data.expected.tcmOnly,
    );
    await page.checkElementCount(page.getAllBadges(page.tcmOnlyRow), 1, data.expected.tcmOnly);

    // Шаг 3: профиль "AAT-REAL ECMTCM 1" — плашки "ECM" и "TCM".
    const bothRow = page.getProfileRow(data.sourceProfileName);
    await page.checkElementCount(bothRow, 1, data.expected.both);
    await page.checkElementCount(page.getModuleBadges(bothRow, 'ecm'), 1, data.expected.both);
    await page.checkElementCount(page.getModuleBadges(bothRow, 'tcm'), 1, data.expected.both);
    await page.checkElementCount(page.getAllBadges(bothRow), 2, expectedResult);
  }
}
