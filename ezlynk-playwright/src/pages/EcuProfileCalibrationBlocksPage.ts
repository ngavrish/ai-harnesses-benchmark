import { test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CALIBRATION_BLOCKS as data } from '../testdata/ecuProfileCalibrationBlocks.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w7.js';

type CalibrationBlocksFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalibrationBlocksFixtures.js').test>[2]
>[0];

type ModuleKind = keyof typeof data.modules;

type ProfileFolder = 'public' | 'draft';

type ProfileRef = { id: number; folder: ProfileFolder };

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

type SourceFile = { name: string; buffer: Buffer };

/**
 * Вкладка "BINARIES & CONFIGURATIONS" ECU-профилей: блоки "ECM/TCM CALIBRATION FILE" и подготовка
 * кейса AA-900345-001 (записанные имена и скачанные файлы "AAT-REAL ECMTCM 1", профили TCM only и OEM).
 */
export class EcuProfileCalibrationBlocksPage extends EcuProfileCreationPage {
  /** Имена файлов из полей "ECM binary file" и "TCM binary file" профиля "AAT-REAL ECMTCM 1". */
  readonly recordedFileNames = new Map<ModuleKind, string>();

  /** Профили, на которых выполняются шаги кейса. */
  readonly caseProfiles = new Map<'ecmOnly' | 'ecmTcm' | 'tcmOnly' | 'oem', ProfileRef>();

  private readonly sourceFiles = new Map<ModuleKind, SourceFile>();

  /** Вход выполнен: без него уборка на стенде невозможна. */
  private sessionReady = false;

  /**
   * Находит блок "<KIND> CALIBRATION FILE" открытой вкладки файлов.
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор блока.
   */
  getCalibrationBlock(kind: ModuleKind): Locator {
    return this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.modules[kind].calibrationBlock }),
    });
  }

  /**
   * Находит значение поля блока калибровочного файла по подписи.
   * @param kind Модуль блока.
   * @param label Подпись поля.
   * @returns Локатор значения поля.
   */
  getBlockValue(kind: ModuleKind, label: RegExp): Locator {
    return this.getCalibrationBlock(kind)
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: label }) })
      .locator('app-pair-content');
  }

  /**
   * Находит значение "<KIND> binary type" блока.
   * @param kind Модуль блока.
   * @returns Локатор типа бинарного файла.
   */
  getBinaryType(kind: ModuleKind): Locator {
    return this.getBlockValue(kind, data.modules[kind].binaryType).locator('app-ecu-profile-type');
  }

  /**
   * Находит имя файла в поле "<KIND> binary file" блока.
   * @param kind Модуль блока.
   * @returns Локатор имени файла (вместе со ссылкой "Download").
   */
  getBinaryFile(kind: ModuleKind): Locator {
    return this.getBlockValue(kind, data.modules[kind].binaryFile).locator('.file-name');
  }

  /**
   * Находит ссылку "Download" блока.
   * @param kind Модуль блока.
   * @returns Локатор ссылки.
   */
  getDownloadLink(kind: ModuleKind): Locator {
    return this.getCalibrationBlock(kind)
      .locator('.download-link')
      .filter({ hasText: data.downloadLink });
  }

  /**
   * Находит переключатель "Perform file corrections" блока.
   * @param kind Модуль блока.
   * @returns Локатор переключателя.
   */
  getFileCorrectionsSwitch(kind: ModuleKind): Locator {
    return this.getCalibrationBlock(kind)
      .locator('app-pair.file-corrections__item')
      .filter({ has: this.page.locator('app-pair-key', { hasText: data.fileCorrections }) })
      .locator('app-round-switch');
  }

  /**
   * Находит кнопку "+ New" папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page
      .locator('app-button-icon.more-icon-container__button-icon')
      .filter({ hasText: data.newButton });
  }

  /**
   * Находит блок загрузки файла шага "3. Upload binary files".
   * @param kind Модуль: ECM или TCM.
   * @returns Локатор блока загрузки.
   */
  getUploadBlock(kind: ModuleKind): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', {
        hasText: data.modules[kind].uploadBlock,
      }),
    });
  }

  /**
   * Находит вариант поля "Is this file OEM?" блока загрузки.
   * @param kind Модуль блока загрузки.
   * @param oem Ответ "Yes" (true) или "No" (false).
   * @returns Локатор переключателя.
   */
  getOemRadio(kind: ModuleKind, oem: boolean): Locator {
    return this.getUploadBlock(kind)
      .locator('.oem app-radio')
      .filter({ hasText: oem ? data.oemYes : data.oemNo });
  }

  /**
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Читает полный список профилей корня Cal ID через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня Cal ID.
   */
  async readFolderProfiles(folder: ProfileFolder): Promise<Array<{ id: number; name: string }>> {
    const path = `${folder === 'public' ? data.api.publicList : data.api.draftList}${data.api.fullListQuery}`;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Находит общий профиль техника A на PUBLIC корня Cal ID по точному имени.
   * @param name Имя профиля.
   * @returns Ссылка на профиль.
   */
  async findPublicProfile(name: string): Promise<ProfileRef> {
    const profiles = await this.readFolderProfiles('public');
    const found = profiles.filter((profile) => profile.name === name);
    if (found.length !== 1)
      throw new Error(`Профиль ${name} в PUBLIC ${data.calId}: ${found.length}`);
    return { id: found[0]?.id ?? 0, folder: 'public' };
  }

  /**
   * Открывает вкладку "BINARIES & CONFIGURATIONS" профиля и дожидается первого блока калибровочного файла.
   * @param profile Профиль кейса.
   */
  async openBinariesTabOf(profile: ProfileRef): Promise<void> {
    const route = profile.folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${profile.id}/files`);
    await this.checkText(this.activeProfileTab, data.binariesTab);
    await this.waitFor(this.page.locator('app-panel-body .file-name').first());
  }

  /**
   * Запоминает имя файла блока "<KIND> CALIBRATION FILE" и скачивает файл ссылкой "Download".
   * @param kind Модуль блока.
   */
  async saveSourceFile(kind: ModuleKind): Promise<void> {
    const name = await test.step(`Прочитать имя файла [модуль=${kind}]`, () =>
      this.getBinaryFile(kind).evaluate(
        (element) => element.firstChild?.textContent?.trim() ?? '',
      ));
    await this.checkPattern(name, /\.bin$/i, `имя ${kind}-файла записано`);
    this.recordedFileNames.set(kind, name);
    await this.click(this.getDownloadLink(kind));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${name.replace(/\./g, '\\.')}$`),
      `имя скачанного ${kind}-файла`,
    );
    const buffer = await test.step(`Прочитать скачанный файл [файл=${name}]`, async () =>
      readFile(await download.path()));
    this.sourceFiles.set(kind, { name, buffer });
  }

  /**
   * Записывает имена файлов и скачивает ECM- и TCM-файлы профиля "AAT-REAL ECMTCM 1".
   */
  async saveSourceFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openBinariesTabOf(this.getCaseProfile('ecmTcm'));
    await this.saveSourceFile('ecm');
    await this.saveSourceFile('tcm');
  }

  /**
   * Возвращает профиль кейса, найденный или созданный в Preconditions.
   * @param key Профиль кейса.
   * @returns Ссылка на профиль.
   */
  getCaseProfile(key: 'ecmOnly' | 'ecmTcm' | 'tcmOnly' | 'oem'): ProfileRef {
    const profile = this.caseProfiles.get(key);
    if (!profile) throw new Error(`Профиль кейса ${key} не подготовлен`);
    return profile;
  }

  /**
   * Нажимает кнопку шага визарда и дожидается шага с заголовком.
   * @param button Текст кнопки ("Next").
   * @param title Заголовок следующего шага.
   */
  async openWizardStep(button: string, title: RegExp): Promise<void> {
    await this.click(this.getActiveButton(button));
    await this.waitFor(this.activeTitle.filter({ hasText: title }));
  }

  /**
   * Выбирает скачанный файл в блоке загрузки шага 3 и дожидается проверки файла стендом.
   * @param kind Модуль блока загрузки.
   */
  async selectBinaryFile(kind: ModuleKind): Promise<void> {
    const file = this.sourceFiles.get(kind);
    if (!file) throw new Error(`Файл ${kind} не скачан`);
    const { validatePath } = data.modules[kind];
    const validated = this.startSlowResponseWait(
      validatePath,
      (response) => new URL(response.url()).pathname === validatePath,
      data.fileTransferTimeoutMs,
    );
    const input = this.getUploadBlock(kind).locator('input[type="file"]');
    await test.step(`Выбрать файл [файл=${file.name}, модуль=${kind}]`, () =>
      input.setInputFiles({
        name: file.name,
        mimeType: 'application/octet-stream',
        buffer: file.buffer,
      }));
    const response = await validated();
    await this.checkEqual(response.ok(), true, `проверка ${kind}-файла принята стендом`);
  }

  /**
   * Создаёт ECU-профиль кейса через "+ New" → "Create ECU Profile" на DRAFT папки Cal ID с одним файлом.
   * Шаг "4. Select configuration" без предвыбора: выбирается "No configuration"; при OEM = Yes стенд
   * пропускает шаги конфигурации и "Create as" и создаёт профиль на PUBLIC.
   * @param name Имя профиля с меткой прогона.
   * @param kind Модуль загружаемого файла.
   * @param oem Ответ "Is this file OEM?".
   * @returns Ссылка на созданный профиль.
   */
  async createCaseProfile(name: string, kind: ModuleKind, oem: boolean): Promise<ProfileRef> {
    const listed = this.startSlowResponseWait(
      data.api.draftList,
      (response) => new URL(response.url()).pathname === data.api.draftList && response.ok(),
      data.listTimeoutMs,
    );
    await this.openRoute(data.routes.draftFolder);
    await listed();
    await this.click(this.newButton);
    await this.trackMapConfigs();
    await this.click(this.getMenuItem(data.createProfileOption));
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();

    await this.openWizardStep('Next', data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    await this.openWizardStep('Next', data.stepTitles.upload);

    await this.selectBinaryFile(kind);
    await this.click(this.getOemRadio(kind, oem).locator('label'));
    await this.checkClass(this.getOemRadio(kind, oem).locator('.dot'), /\bchecked\b/);
    await this.openWizardStep('Next', data.stepTitles.afterUpload);

    if (await this.activeTitle.filter({ hasText: data.stepTitles.configuration }).count()) {
      const noConfiguration = this.activeStep.locator('[test-id$="_no-config"]');
      const lists = await noConfiguration.count();
      for (let index = 0; index < lists; index += 1) {
        await this.click(noConfiguration.nth(index));
        await this.checkClass(noConfiguration.nth(index), /\bcheck\b/);
      }
      await this.openWizardStep('Next', data.stepTitles.details);
    }
    await this.checkText(this.activeTitle, data.stepTitles.details);
    if (!(await this.getActiveButton('Create').count())) {
      await this.openWizardStep('Next', data.stepTitles.createAs);
      await this.checkClass(this.draftProfileRadio.locator('.dot'), /\bchecked\b/);
      await this.waitFor(this.openInEditorBox.locator('.icon'));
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
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    const infoRoute = new RegExp(
      `/wp/ecuProfile/list/(public|draft)/${data.calId}/profile/${id}/info`,
    );
    await test.step(`Дождаться страницы профиля [путь=${infoRoute}]`, () =>
      this.page.waitForURL(infoRoute, { timeout: data.listTimeoutMs }));
    const folder: ProfileFolder = this.page.url().includes('/list/draft/') ? 'draft' : 'public';
    return { id, folder };
  }

  /**
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param profile Профиль кейса.
   */
  async deleteProfileFromInfo(profile: ProfileRef): Promise<void> {
    const route = profile.folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${profile.id}/info`);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.deleteTimeoutMs,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.deleteOption));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого прогона (имя с префиксом кейса и меткой прогона) из PUBLIC и DRAFT.
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.sessionReady) return;
    for (const folder of ['public', 'draft'] as const) {
      const profiles = await this.readFolderProfiles(folder);
      const own = profiles.filter(
        (profile) => profile.name.startsWith(data.profilePrefix) && isRunName(profile.name),
      );
      for (const profile of own) await this.deleteProfileFromInfo({ id: profile.id, folder });
    }
  }

  /**
   * Выполняет Preconditions: вход, уборка остатков прогона, записанные имена и скачанные файлы
   * "AAT-REAL ECMTCM 1", профили "AA-900345 TCM only" и "AA-900345 OEM".
   */
  async prepareCalibrationBlocksCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteRunProfiles();
    this.caseProfiles.set('ecmOnly', await this.findPublicProfile(data.ecmOnlyProfileName));
    this.caseProfiles.set('ecmTcm', await this.findPublicProfile(data.ecmTcmProfileName));
    await this.saveSourceFiles();
    this.caseProfiles.set(
      'tcmOnly',
      await this.createCaseProfile(data.tcmOnlyProfileName, 'tcm', false),
    );
    this.caseProfiles.set('oem', await this.createCaseProfile(data.oemProfileName, 'ecm', true));
  }

  /**
   * Выполняет Cleanup: удаляет профили "AA-900345 TCM only" и "AA-900345 OEM" и скачанные файлы.
   */
  async cleanUpCalibrationBlocksCase(): Promise<void> {
    await cleanUpAll([() => this.deleteRunProfiles(), () => this.deleteDownloadedFiles()]);
  }

  /**
   * Проверяет, что в блоке есть переключатель "Perform file corrections" и ссылка "Download".
   * @param kind Модуль блока.
   * @param expectedResult Пункт Expected results.
   */
  async checkBlockControls(kind: ModuleKind, expectedResult: string): Promise<void> {
    await this.checkVisibility(this.getFileCorrectionsSwitch(kind), expectedResult);
    await this.checkElementCount(
      this.getFileCorrectionsSwitch(kind).locator('input[type="checkbox"]'),
      1,
      expectedResult,
    );
    await this.checkVisibility(this.getDownloadLink(kind), expectedResult);
  }

  /**
   * Проверяет имя файла в поле "<KIND> binary file" блока.
   * @param kind Модуль блока.
   * @param name Ожидаемое имя файла.
   * @param expectedResult Пункт Expected results.
   */
  async checkBinaryFileName(kind: ModuleKind, name: string, expectedResult: string): Promise<void> {
    await this.checkText(
      this.getBinaryFile(kind),
      new RegExp(`^\\s*${name.replace(/\./g, '\\.')}\\s+Download\\s*$`),
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900345-001: блоки калибровочных файлов вкладки "BINARIES & CONFIGURATIONS"
   * соответствуют модулям и типу профиля (ECM only, TCM only, ECM+TCM, OEM).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalibrationBlocks({
    calibrationBlocksPage: page,
    expectedResult,
  }: CalibrationBlocksFixtures): Promise<void> {
    const { expected } = data;
    const ecmName = page.recordedFileNames.get('ecm') ?? '';
    const tcmName = page.recordedFileNames.get('tcm') ?? '';

    // Шаг 1: "AAT-REAL ECM only".
    await page.openBinariesTabOf(page.getCaseProfile('ecmOnly'));
    await page.checkVisibility(page.getCalibrationBlock('ecm'), expected.ecmOnlyBlock);
    await page.checkText(page.getBinaryType('ecm'), data.proprietary, expected.ecmOnlyBlock);
    await page.checkBinaryFileName('ecm', data.ecmOnlyFileName, expected.ecmOnlyBlock);
    await page.checkBlockControls('ecm', expected.ecmOnlyBlock);
    await page.checkElementCount(page.getCalibrationBlock('tcm'), 0, expected.ecmOnlyNoTcm);

    // Шаг 2: "AA-900345 TCM only".
    await page.openBinariesTabOf(page.getCaseProfile('tcmOnly'));
    await page.checkVisibility(page.getCalibrationBlock('tcm'), expected.tcmOnlyBlock);
    await page.checkText(page.getBinaryType('tcm'), data.proprietary, expected.tcmOnlyBlock);
    await page.checkBinaryFileName('tcm', tcmName, expected.tcmOnlyBlock);
    await page.checkBlockControls('tcm', expected.tcmOnlyBlock);
    await page.checkElementCount(page.getCalibrationBlock('ecm'), 0, expected.tcmOnlyNoEcm);

    // Шаг 3: "AAT-REAL ECMTCM 1".
    await page.openBinariesTabOf(page.getCaseProfile('ecmTcm'));
    await page.checkBinaryFileName('ecm', ecmName, expected.bothBlocks);
    await page.checkBinaryFileName('tcm', tcmName, expected.bothBlocks);
    await page.checkBlockControls('ecm', expected.bothBlocks);
    await page.checkBlockControls('tcm', expected.bothBlocks);

    // Шаг 4: "AA-900345 OEM"; проверяется каждый имеющийся блок, хотя бы один блок есть.
    await page.openBinariesTabOf(page.getCaseProfile('oem'));
    const blocks = page.page.locator('app-panel-body').filter({
      has: page.page.locator('app-panel-header', {
        hasText: /^\s*(ECM|TCM) calibration file\s*$/i,
      }),
    });
    await page.checkVisibility(blocks.first(), expected.oemType);
    const present: ModuleKind[] = [];
    for (const kind of ['ecm', 'tcm'] as const)
      if (await page.getCalibrationBlock(kind).count()) present.push(kind);
    await page.checkElementCount(blocks, present.length, expected.oemType);
    for (const kind of present.slice(0, -1))
      await page.checkTextContains(page.getBinaryType(kind), data.proprietaryOem, expected.oemType);
    await page.checkTextContains(
      page.getBinaryType(present.at(-1) ?? 'ecm'),
      data.proprietaryOem,
      expectedResult,
    );
  }
}
