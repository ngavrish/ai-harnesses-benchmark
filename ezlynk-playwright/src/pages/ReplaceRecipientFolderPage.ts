import { type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { REPLACE_RECIPIENT_FOLDER as data } from '../testdata/replaceRecipientFolder.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplaceSharedPage } from './EcuProfileReplaceSharedPage.js';

type ReplaceRecipientFolderFixtures = Parameters<
  Parameters<typeof import('../testdata/replaceRecipientFolderFixtures.js').test>[2]
>[0];

/** Идентификаторы сущностей техника A, созданных в Preconditions. */
type OwnerIds = {
  sourceId: number;
  replacementId: number;
  sourceFolderId: number;
  replacementFolderId: number;
};

/**
 * Визард "Replace profile" кейса AA-900516-001 в сессии техника A. Preconditions: две папки кейса,
 * исходный профиль и профиль замены (Copy → Publish → Move) в разных папках, шара исходного профиля
 * технику B и визард замены на шаге "Confirm replacement". Cleanup: "Unshare" технику B, удаление
 * своих профилей и папок.
 */
export class ReplaceRecipientFolderPage extends EcuProfileReplaceSharedPage {
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private ownerLoggedIn = false;

  private ownerIds: Partial<OwnerIds> = {};

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page, 0);
  }

  /**
   * Возвращает идентификаторы профилей и папок кейса.
   * @returns Идентификаторы исходного профиля, профиля замены и их папок.
   */
  get caseOwnerIds(): OwnerIds {
    const { sourceId, replacementId, sourceFolderId, replacementFolderId } = this.ownerIds;
    if (
      sourceId === undefined ||
      replacementId === undefined ||
      sourceFolderId === undefined ||
      replacementFolderId === undefined
    )
      throw new Error('Профили и папки кейса не созданы');
    return { sourceId, replacementId, sourceFolderId, replacementFolderId };
  }

  /**
   * Создаёт папку в корне Cal ID через "+ New" → "Create folder".
   * @param name Имя папки.
   * @returns Идентификатор созданной папки.
   */
  async createOwnerFolder(name: string): Promise<number> {
    await this.sharer.openCalIdRoot();
    await this.sharer.createCaseFolder(name);
    const folder = ((await this.sharer.readCalIdList()).folders ?? []).find(
      (item) => item.name === name,
    );
    if (!folder) throw new Error(`Нет папки "${name}" в корне Cal ID`);
    return folder.id;
  }

  /**
   * Создаёт public-профиль (Copy → Publish) и перемещает его в папку через INFO → 3dot → "Move".
   * @param templateId Идентификатор шаблона.
   * @param name Имя профиля.
   * @param folderName Имя папки назначения.
   * @returns Идентификатор профиля.
   */
  async createFolderProfile(templateId: number, name: string, folderName: string): Promise<number> {
    const id = await this.createCaseProfile(templateId, name);
    await this.sharer.submitProfileMove(id, folderName);
    return id;
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" → "Share".
   * @param id Идентификатор исходного профиля.
   */
  async submitOwnerShare(id: number): Promise<void> {
    const { sharer } = this;
    sharer.recipientEmail = shareData.readEnv('TECH_B_EMAIL');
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
   * Preconditions техника A: вход, уборка остатков, две папки кейса, исходный профиль в одной,
   * профиль замены в другой и шара исходного профиля технику B.
   */
  async prepareOwnerProfiles(): Promise<void> {
    await this.logIn();
    this.ownerLoggedIn = true;
    await this.deleteOwnerCaseData();
    const template = ((await this.sharer.readCalIdList()).profiles ?? []).find(
      (profile) => profile.name === data.templateProfileName,
    );
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в корне Cal ID`);
    this.ownerIds.sourceFolderId = await this.createOwnerFolder(data.sourceFolderName);
    this.ownerIds.replacementFolderId = await this.createOwnerFolder(data.replacementFolderName);
    this.ownerIds.sourceId = await this.createFolderProfile(
      template.id,
      data.sourceName,
      data.sourceFolderName,
    );
    this.ownerIds.replacementId = await this.createFolderProfile(
      template.id,
      data.replacementName,
      data.replacementFolderName,
    );
    await this.submitOwnerShare(this.ownerIds.sourceId);
  }

  /**
   * Открывает визард замены исходного профиля и доходит до шага "Confirm replacement":
   * "Choose from existing profiles" → профиль замены → тиры → пустые release notes; чекбокс
   * "Remove old profile after replacement" остаётся выключенным.
   */
  async openReplaceWizardAtConfirm(): Promise<void> {
    const { sourceId } = this.caseOwnerIds;
    await this.openProfileInfo('public', sourceId);
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.click(this.existingToggleDot);
    await this.checkClass(this.existingToggleDot, /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.select);
    const row = this.getPickerRow(data.replacementName);
    await this.waitForSlowElement(row);
    await this.click(row);
    await this.checkClass(row, data.pickedClass);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.tiers);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.notes);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
    await this.checkElementCount(this.confirmCheckboxes, 2);
    for (const checkbox of await this.confirmCheckboxes.all())
      await this.checkCheckbox(checkbox, { not: true });
  }

  /**
   * Удаляет свои профили и папки кейса: профили в папках кейса, остатки в корне PUBLIC/DRAFT
   * по имени, затем папки кейса через 3dot → "Delete".
   */
  async deleteOwnerCaseData(): Promise<void> {
    const profileNames = [data.sourceName, data.replacementName];
    const folderNames = [data.sourceFolderName, data.replacementFolderName];
    const folders = ((await this.sharer.readCalIdList()).folders ?? []).filter(
      (folder) => folderNames.includes(folder.name) && isRunName(folder.name),
    );
    for (const folder of folders) {
      const inner = await this.sharer.readCalIdList(folder.id);
      const foreign = [...(inner.folders ?? []), ...(inner.profiles ?? [])].filter(
        (item) => !isRunName(item.name),
      );
      if (foreign.length)
        throw new Error(`В папке "${folder.name}" лежат чужие элементы — не удаляю`);
      for (const profile of inner.profiles ?? [])
        await this.deleteFolderProfile(folder.id, profile.id);
    }
    await this.deleteRootProfilesNamed(profileNames);
    let leftover = (await this.sharer.openCalIdRoot()).find((folder) =>
      folderNames.includes(folder.name),
    );
    while (leftover) {
      await this.sharer.deleteFolderWithMenu(leftover.id);
      leftover = (await this.sharer.openCalIdRoot()).find((folder) =>
        folderNames.includes(folder.name),
      );
    }
  }

  /**
   * Cleanup техника A: "Unshare" технику B на профиле замены (и на исходном, если замена не прошла),
   * затем удаление своих профилей и папок.
   */
  async cleanUpOwnerCase(): Promise<void> {
    if (!this.ownerLoggedIn) return;
    const shared = [this.ownerIds.replacementId, this.ownerIds.sourceId].filter(
      (id): id is number => id !== undefined,
    );
    await cleanUpAll([
      ...shared.map((id) => () => this.stopRecipientSharing(id)),
      () => this.deleteOwnerCaseData(),
    ]);
    this.ownerIds = {};
  }

  /**
   * Сценарий AA-900516-001: техник A подтверждает замену расшаренного профиля существующим профилем
   * из другой папки; профиль замены остаётся в папке владельца и занимает папку получателя.
   * @param fixtures Визард замены на шаге "Confirm replacement", сессия техника B и пункт 4.1.
   */
  static async checkReplacementTakesRecipientFolder({
    replaceRecipientFolderPage: page,
    replaceRecipientFolderRecipient: recipient,
    expectedResult,
  }: ReplaceRecipientFolderFixtures): Promise<void> {
    const { expected } = data;
    const { sourceId, replacementId, replacementFolderId } = page.caseOwnerIds;

    // Шаг 1: "Confirm".
    const replacementPath = data.api.buildReplacement(sourceId, replacementId);
    const replaced = page.startSlowResponseWait(
      replacementPath,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === replacementPath,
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

    // Шаг 3: исходная папка профиля замены в сессии техника A.
    const ownerProfiles = await page.openCaseFolder(replacementFolderId);
    await page.checkContains(
      ownerProfiles.map((item) => item.id),
      replacementId,
      'профили папки владельца с профилем замены в API',
      expected.ownerFolder,
    );
    await page.waitForSlowElement(page.tableRows.first());
    await page.checkVisibility(page.getProfileRowById(replacementId), expected.ownerFolder);

    // Шаг 4: папка получателя, где до замены лежал исходный профиль.
    await recipient.waitForReplacementInFolder(data.replacementName);
    const recipientProfiles = await recipient.openRecipientFolder();
    await recipient.checkElementCount(
      recipient.getProfileRow(data.sourceName),
      0,
      expected.recipientFolder,
    );
    await recipient.checkVisibility(
      recipient.getProfileRow(data.replacementName),
      expected.recipientFolder,
    );
    await recipient.checkDeepEqual(
      recipientProfiles.map((item) => item.name),
      [data.replacementName],
      'профили папки получателя в API',
      expectedResult,
    );
  }
}
