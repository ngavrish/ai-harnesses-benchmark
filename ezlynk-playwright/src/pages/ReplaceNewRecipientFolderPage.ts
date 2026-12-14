import { test, type Download, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { REPLACE_NEW_RECIPIENT_FOLDER as data } from '../testdata/replaceNewRecipientFolder.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplaceSharedPage } from './EcuProfileReplaceSharedPage.js';
import { formatExactText } from './EcuProfileReplacePage.js';

type ReplaceNewRecipientFolderFixtures = Parameters<
  Parameters<typeof import('../testdata/replaceNewRecipientFolderFixtures.js').test>[2]
>[0];

/** Идентификаторы сущностей техника A, созданных в Preconditions. */
type OwnerCaseIds = { ownerFolderId: number; sourceId: number };

/**
 * Визард "Replace profile" → "Create a new profile" кейса AA-900533-001 в сессии техника A.
 * Preconditions: скачанный ECM-файл F1112C67E.bin, папка "AA-900533 owner", public-профиль
 * "AA-900533 source" в ней, шара технику B и визард замены на шаге "Confirm replacement".
 * Cleanup: "Unshare" технику B, удаление своих профилей, папки и скачанного файла.
 */
export class ReplaceNewRecipientFolderPage extends EcuProfileReplaceSharedPage {
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private ownerSignedIn = false;

  private ownerCase: Partial<OwnerCaseIds> = {};

  /** ECM-файл F1112C67E.bin, скачанный в Preconditions. */
  private caseEcmDownload: Download | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page, 0);
  }

  /**
   * Возвращает идентификаторы папки владельца и исходного профиля.
   * @returns Идентификаторы сущностей кейса.
   */
  get ownerCaseIds(): OwnerCaseIds {
    const { ownerFolderId, sourceId } = this.ownerCase;
    if (ownerFolderId === undefined || sourceId === undefined)
      throw new Error('Папка и исходный профиль кейса не созданы');
    return { ownerFolderId, sourceId };
  }

  /**
   * Находит переключатель "Create a new profile" шага 1.
   * @returns Локатор точки переключателя.
   */
  get creatingToggleDot(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-creating"] .dot');
  }

  /**
   * Находит поле выбора ECM-файла шага "2. Upload binary files" (первый блок — ECM BINARY FILE).
   * @returns Локатор поля выбора файла.
   */
  get ecmFileInput(): Locator {
    return this.wizardStep.locator('input[type="file"]').first();
  }

  /**
   * Находит вариант "No" поля "Is this file OEM?" загруженного ECM-файла.
   * @returns Локатор точки переключателя.
   */
  get ecmOemNoDot(): Locator {
    return this.wizardStep
      .locator('.oem')
      .first()
      .locator('app-radio')
      .filter({ hasText: data.oemNo })
      .locator('.dot');
  }

  /**
   * Находит пункт "No configuration" списка ECM CONFIGURATION.
   * @returns Локатор пункта списка.
   */
  get ecmNoConfigItem(): Locator {
    return this.wizardStep.locator('[test-id$="_no-config"]').first();
  }

  /**
   * Находит поле "Profile name" шага "Adjust profile info".
   * @returns Локатор поля ввода.
   */
  get newProfileNameInput(): Locator {
    return this.wizardStep.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит строку профиля в открытой папке по имени.
   * @param name Имя профиля.
   * @returns Локатор строки таблицы.
   */
  getFolderProfileRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin: вкладка "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1" →
   * "Download" в блоке "ECM CALIBRATION FILE" → пароль {{TEST_PASSWORD}} → "Confirm".
   */
  async saveCaseEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const source = ((await this.sharer.readCalIdList()).profiles ?? []).find(
      (profile) => profile.name === data.binarySourceProfileName,
    );
    if (!source) throw new Error(`Нет профиля ${data.binarySourceProfileName} в корне Cal ID`);
    await this.openRoute(data.routes.buildFiles(source.id));
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    await this.waitForSlowElement(block.locator('.download-link'));
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    this.caseEcmDownload = await this.confirmDownload(
      data.api.passwordSecret,
      data.slowResponseTimeoutMs,
    );
    await this.checkPattern(
      this.caseEcmDownload.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Создаёт папку "AA-900533 owner" в корне Cal ID через "+ New" → "Create folder".
   * @returns Идентификатор созданной папки.
   */
  async createOwnerCaseFolder(): Promise<number> {
    const name = data.ownerFolderName;
    await this.sharer.openCalIdRoot();
    await this.sharer.createCaseFolder(name);
    const folder = ((await this.sharer.readCalIdList()).folders ?? []).find(
      (item) => item.name === name,
    );
    if (!folder) throw new Error(`Нет папки "${name}" в корне Cal ID`);
    return folder.id;
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль отмечен → "Next" → "Share".
   * @param id Идентификатор исходного профиля.
   */
  async submitSourceShareToRecipient(id: number): Promise<void> {
    const { sharer } = this;
    sharer.recipientEmail = data.readEnv('TECH_B_EMAIL');
    await sharer.openProfileInfo(id);
    await sharer.openShareWizard();
    await sharer.fillTechnicianEmail(sharer.recipientEmail);
    await sharer.waitFor(sharer.nextButton.and(this.page.locator(':not(.disabled)')));
    await sharer.submitNextStep('GET', shareData.api.availableCalIds);
    await sharer.click(sharer.getCalIdItem(data.calId));
    await sharer.submitNextStep('POST', shareData.api.availableProfiles);
    const row = sharer.getTreeProfile(data.sourceName);
    await sharer.scrollToRow(row);
    await sharer.checkClass(row, data.checkedClass);
    await sharer.submitNextStep('POST', shareData.api.uses);
    await sharer.fill(sharer.getAddUsesInput(data.rateTag), data.addUses);
    await sharer.submitShareCreation();
    await sharer.waitFor(sharer.wizard, 'detached');
  }

  /**
   * Preconditions техника A: вход, уборка остатков, скачивание ECM-файла, папка "AA-900533 owner",
   * public-профиль "AA-900533 source" в ней и шара профиля технику B.
   */
  async prepareOwnerSource(): Promise<void> {
    await this.logIn();
    this.ownerSignedIn = true;
    await this.deleteOwnerCaseItems();
    await this.saveCaseEcmFile();
    const template = ((await this.sharer.readCalIdList()).profiles ?? []).find(
      (profile) => profile.name === data.templateProfileName,
    );
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в корне Cal ID`);
    this.ownerCase.ownerFolderId = await this.createOwnerCaseFolder();
    this.ownerCase.sourceId = await this.createCaseProfile(template.id, data.sourceName);
    await this.sharer.submitProfileMove(this.ownerCase.sourceId, data.ownerFolderName);
    await this.submitSourceShareToRecipient(this.ownerCase.sourceId);
  }

  /**
   * Загружает скачанный ECM-файл в блок "ECM BINARY FILE" шага "2. Upload binary files" и дожидается
   * проверки файла стендом.
   */
  async selectCaseEcmFile(): Promise<void> {
    if (!this.caseEcmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.caseEcmDownload.path());
    const validated = this.startSlowResponseWait(
      data.api.validateEcm,
      (response) => new URL(response.url()).pathname === data.api.validateEcm,
      data.slowResponseTimeoutMs,
    );
    await test.step(`Выбрать файл в блоке ECM [файл=${data.ecmFileName}]`, () =>
      this.ecmFileInput.setInputFiles({
        name: data.ecmFileName,
        mimeType: 'application/octet-stream',
        buffer,
      }));
    await this.checkEqual((await validated()).ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.ecmOemNoDot);
  }

  /**
   * Открывает визард замены исходного профиля и доходит до шага "Confirm replacement": "Create a new
   * profile" → загрузка ECM-файла, "No" в "Is this file OEM?" → "No configuration" → имя
   * "AA-900533 new" → без release notes; "Remove old profile after replacement" выключен.
   */
  async openReplaceNewWizardAtConfirm(): Promise<void> {
    const { sourceId } = this.ownerCaseIds;
    await this.openProfileInfo('public', sourceId);
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.checkClass(this.creatingToggleDot, /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    await this.selectCaseEcmFile();
    await this.click(this.ecmOemNoDot);
    await this.checkClass(this.ecmOemNoDot, /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.configuration);
    await this.click(this.ecmNoConfigItem);
    await this.checkClass(this.ecmNoConfigItem, data.pickedClass);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.adjust);
    await this.fill(this.newProfileNameInput, data.newName);
    await this.checkValue(this.newProfileNameInput, data.newName);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.notes);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
    await this.checkText(this.getConfirmName(/^\s*with\s*$/i), formatExactText(data.newName));
    await this.checkElementCount(this.confirmCheckboxes, 2);
    for (const checkbox of await this.confirmCheckboxes.all())
      await this.checkCheckbox(checkbox, { not: true });
  }

  /**
   * Читает профили кейса (имена с меткой прогона) в корне PUBLIC и в папке владельца.
   * @returns Найденные профили с id папки (null — корень).
   */
  async readOwnerCaseProfiles(): Promise<{ id: number; folderId: number | null }[]> {
    const names = [data.sourceName, data.newName];
    const found: { id: number; folderId: number | null }[] = [];
    const root = await this.sharer.readCalIdList();
    for (const profile of root.profiles ?? [])
      if (names.includes(profile.name)) found.push({ id: profile.id, folderId: null });
    for (const folder of root.folders ?? []) {
      if (folder.name !== data.ownerFolderName) continue;
      for (const profile of (await this.sharer.readCalIdList(folder.id)).profiles ?? [])
        if (names.includes(profile.name)) found.push({ id: profile.id, folderId: folder.id });
    }
    return found;
  }

  /**
   * Удаляет профили кейса через 3dot → "Delete" (в папке владельца и в корне PUBLIC/DRAFT), затем
   * папку "AA-900533 owner" через 3dot → "Delete". Папка с чужими элементами не удаляется.
   */
  async deleteOwnerCaseItems(): Promise<void> {
    const name = data.ownerFolderName;
    for (const profile of await this.readOwnerCaseProfiles())
      if (profile.folderId !== null) await this.deleteFolderProfile(profile.folderId, profile.id);
    await this.deleteRootProfilesNamed([data.sourceName, data.newName]);
    const folders = ((await this.sharer.readCalIdList()).folders ?? []).filter(
      (folder) => folder.name === name && isRunName(folder.name),
    );
    for (const folder of folders) {
      const inner = await this.sharer.readCalIdList(folder.id);
      const foreign = [...(inner.folders ?? []), ...(inner.profiles ?? [])].filter(
        (item) => !isRunName(item.name),
      );
      if (foreign.length) throw new Error(`В папке "${name}" лежат чужие элементы — не удаляю`);
      await this.sharer.openCalIdRoot();
      await this.sharer.deleteFolderWithMenu(folder.id);
    }
  }

  /**
   * Cleanup техника A: "Unshare" технику B на вкладке "TECH-TO-TECH SHARING" нового и исходного
   * профилей, удаление профилей и папки кейса, удаление скачанного файла.
   */
  async cleanUpOwnerSource(): Promise<void> {
    if (!this.ownerSignedIn) return;
    const shared = await this.readOwnerCaseProfiles();
    await cleanUpAll([
      ...shared.map((profile) => () => this.stopRecipientSharing(profile.id)),
      () => this.deleteOwnerCaseItems(),
      () => this.deleteDownloadedFiles(),
    ]);
    this.ownerCase = {};
  }

  /**
   * Сценарий AA-900533-001: техник A подтверждает замену расшаренного профиля новым профилем; новый
   * профиль появляется рядом с исходным в папке владельца и на месте исходного в папке получателя.
   * @param fixtures Визард замены на шаге "Confirm replacement", сессия техника B и пункт 4.1.
   */
  static async checkNewProfileKeepsFolders({
    replaceNewRecipientFolderPage: page,
    replaceNewRecipientFolderRecipient: recipient,
    expectedResult,
  }: ReplaceNewRecipientFolderFixtures): Promise<void> {
    const { expected } = data;
    const { sourceId, ownerFolderId } = page.ownerCaseIds;

    // Шаг 1: "Confirm".
    const replacePath = data.api.buildReplaceNew(sourceId);
    const replaced = page.startSlowResponseWait(
      replacePath,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === replacePath,
      data.slowResponseTimeoutMs,
    );
    await page.click(page.getWizardButton(data.buttons.confirm));
    await page.checkEqual(
      (await replaced()).ok(),
      true,
      'замена принята стендом',
      expected.replaced,
    );
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replaced);
    await page.checkElementCount(page.wizardSteps, 0, expected.replaced);

    // Шаг 2: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', data.buttons.ok));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 3: папка "AA-900533 owner" в сессии техника A.
    const ownerProfiles = (await page.openCaseFolder(ownerFolderId)).map((item) => item.name);
    await page.checkContains(
      ownerProfiles,
      data.newName,
      'новый профиль в списке папки владельца',
      expected.ownerFolder,
    );
    await page.checkContains(
      ownerProfiles,
      data.sourceName,
      'исходный профиль в списке папки владельца',
      expected.ownerFolder,
    );
    await page.waitForSlowElement(page.getFolderProfileRow(data.newName));
    await page.checkVisibility(page.getFolderProfileRow(data.sourceName), expected.ownerFolder);
    await page.checkVisibility(page.getFolderProfileRow(data.newName), expected.ownerFolder);

    // Шаг 4: папка "AA-900533 recipient" в сессии техника B.
    await recipient.waitForReplacementInFolder(data.newName);
    const recipientProfiles = await recipient.openRecipientFolder();
    await recipient.checkElementCount(
      recipient.getProfileRow(data.sourceName),
      0,
      expected.recipientFolder,
    );
    await recipient.checkVisibility(
      recipient.getProfileRow(data.newName),
      expected.recipientFolder,
    );
    await recipient.checkDeepEqual(
      recipientProfiles.map((item) => item.name),
      [data.newName],
      'профили папки получателя в API',
      expectedResult,
    );
  }
}
