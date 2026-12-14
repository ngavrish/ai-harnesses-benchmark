import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_REPLACE_NEW_SHARED as data } from '../testdata/ecuProfileReplaceNewShared.js';
import { EcuProfileReplaceOemCorrectionsPage } from './EcuProfileReplaceOemCorrectionsPage.js';
import { EcuProfileReplaceSharedPage } from './EcuProfileReplaceSharedPage.js';

type ReplaceNewSharedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceNewSharedFixtures.js').test>[2]
>[0];

/**
 * Визард "Replace profile" с "Create a new profile" для расшаренного технику B профиля кейса
 * AA-900532-001. Preconditions: папка кейса, исходный public-профиль в ней (Copy → Publish → Move),
 * шара технику B, ECM-файл и визард замены до шага "5. Confirm replacement". Cleanup: "Unshare"
 * технику B, удаление профилей и папки кейса через UI, удаление скачанного файла.
 */
export class EcuProfileReplaceNewSharedPage extends EcuProfileReplaceSharedPage {
  /** Скачивание ECM-файла и блок "ECM BINARY FILE" визарда замены в той же сессии техника A. */
  readonly uploader: EcuProfileReplaceOemCorrectionsPage;

  /** Признак входа техником A: без него Cleanup не выполняется. */
  private newCaseLoggedIn = false;

  private newCaseFolderId: number | undefined;

  private newCaseSourceId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
    this.uploader = new EcuProfileReplaceOemCorrectionsPage(page);
  }

  /**
   * Возвращает идентификаторы исходного профиля и папки кейса, созданных в Preconditions.
   * @returns Идентификаторы исходного профиля и папки.
   */
  get newCaseIds(): { sourceId: number; folderId: number } {
    const sourceId = this.newCaseSourceId;
    const folderId = this.newCaseFolderId;
    if (sourceId === undefined || folderId === undefined)
      throw new Error('Исходный профиль и папка кейса не созданы');
    return { sourceId, folderId };
  }

  /**
   * Находит поле "PROFILE NAME" шага "3. Adjust profile info".
   * @returns Локатор поля имени нового профиля.
   */
  get newProfileNameInput(): Locator {
    return this.wizardStep.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Remove old profile after replacement" шага подтверждения.
   * @returns Локатор поля чекбокса.
   */
  get removeOldCheckbox(): Locator {
    return this.wizardStep.locator('app-check-box[test-id$="_remove_old"] input[type="checkbox"]');
  }

  /**
   * Создаёт папку кейса в корне Cal ID через "+ New" → "Create folder".
   * @returns Идентификатор созданной папки.
   */
  async createNewReplaceFolder(): Promise<number> {
    const name = data.folderName;
    await this.sharer.openCalIdRoot();
    await this.sharer.createCaseFolder(name);
    const created = ((await this.sharer.readCalIdList()).folders ?? []).filter(
      (folder) => folder.name === name,
    );
    const folder = created[0];
    if (created.length !== 1 || !folder)
      throw new Error(`Папок "${name}" в корне Cal ID: ${created.length}`);
    return folder.id;
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → исходный профиль отмечен → "Next" → "Add uses:" 2 → "Share".
   * @param id Идентификатор исходного профиля.
   */
  async submitNewReplaceShare(id: number): Promise<void> {
    const { sharer } = this;
    sharer.recipientEmail = data.recipientEmail;
    await sharer.openProfileInfo(id);
    await sharer.openShareWizard();
    await sharer.fillTechnicianEmail(sharer.recipientEmail);
    await sharer.waitFor(sharer.nextButton.and(this.page.locator(':not(.disabled)')));
    await sharer.submitNextStep('GET', shareData.api.availableCalIds);
    await sharer.click(sharer.getCalIdItem(data.calId));
    await sharer.submitNextStep('POST', shareData.api.availableProfiles);
    // Визард открыт с INFO исходного профиля: профиль отмечен по умолчанию.
    const row = sharer.getTreeProfile(data.sourceName);
    await sharer.scrollToRow(row);
    await sharer.checkClass(row, data.checkedClass);
    await sharer.submitNextStep('POST', shareData.api.uses);
    await sharer.fill(sharer.getAddUsesInput(data.rateTag), data.addUses);
    await sharer.submitShareCreation();
    await sharer.waitFor(sharer.wizard, 'detached');
  }

  /**
   * Скачивает ECM-файл со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveReplaceEcmFile(): Promise<void> {
    const { uploader } = this;
    await uploader.restoreAccountPasswordMethod();
    await this.openRoute(data.routes.buildFiles(await uploader.findSourceProfileId()));
    await uploader.saveSourceFile('ecm');
  }

  /**
   * Preconditions техника A: вход, уборка остатков, папка кейса, исходный профиль в ней, шара
   * технику B и скачанный ECM-файл.
   */
  async prepareNewReplaceCase(): Promise<void> {
    await this.logIn();
    this.newCaseLoggedIn = true;
    await this.deleteNewReplaceData();
    const profiles = await this.readSectionProfiles('public');
    const template = profiles.find((profile) => profile.name === data.templateProfileName);
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC`);
    this.newCaseFolderId = await this.createNewReplaceFolder();
    this.newCaseSourceId = await this.createCaseProfile(template.id, data.sourceName);
    // BIN-файлов кейса нет: public-копия переносится в папку кейса через INFO → Move.
    await this.sharer.submitProfileMove(this.newCaseSourceId, data.folderName);
    await this.submitNewReplaceShare(this.newCaseSourceId);
    await this.saveReplaceEcmFile();
  }

  /**
   * Открывает визард замены исходного профиля и доходит до шага "5. Confirm replacement":
   * 3dot → "Replace profile" → "Next" при "Create a new profile" → ECM-файл с OEM "Yes" → "Next" →
   * "Next" на шаге 3 → "Next" на шаге 4.
   */
  async openNewReplaceConfirmStep(): Promise<void> {
    const { sourceId } = this.newCaseIds;
    const { uploader } = this;
    await this.openProfileInfo('public', sourceId);
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.checkClass(uploader.creatingToggleDot, /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    await uploader.selectBinaryFile('ecm');
    const yes = uploader.getOemRadio('ecm', 'yes');
    await this.click(yes.locator('label'));
    await this.checkClass(yes.locator('.dot'), /\bchecked\b/);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.info);
    await this.waitFor(this.newProfileNameInput);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.notes);
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
    await this.checkCheckbox(this.removeOldCheckbox, { not: true });
  }

  /**
   * Читает профили корня раздела Cal ID через API стенда целиком: первая страница таблицы UI
   * вмещает только 15 строк, и на ней может не оказаться нужного профиля.
   * @param section Раздел ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня раздела.
   */
  async readSectionProfiles(section: 'public' | 'draft'): Promise<{ id: number; name: string }[]> {
    const path = data.api.buildSectionList(section);
    const body = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: { id: number; name: string }[] };
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Проверяет, что профиль создан кейсом этого прогона: исходный профиль или профиль, созданный
   * заменой (его имя — имя исходного с суффиксом даты и времени).
   * @param name Имя профиля на стенде.
   * @returns true для профилей кейса.
   */
  isCaseProfile(name: string): boolean {
    return name.startsWith(data.sourceName);
  }

  /**
   * Удаляет профили и папки кейса этого варианта и повтора: снимает шары технику B, удаляет
   * профили кейса (исходный и созданные заменой, их имена начинаются с имени исходного) в папках
   * кейса и в корне PUBLIC/DRAFT, затем пустые папки кейса через 3dot → "Delete".
   */
  async deleteNewReplaceData(): Promise<void> {
    const folders = ((await this.sharer.readCalIdList()).folders ?? []).filter(
      (folder) => folder.name === data.folderName,
    );
    for (const folder of folders) {
      const inner = await this.sharer.readCalIdList(folder.id);
      const foreign = [...(inner.folders ?? []), ...(inner.profiles ?? [])].filter(
        (item) => !this.isCaseProfile(item.name),
      );
      if (foreign.length)
        throw new Error(`В папке "${folder.name}" лежат чужие элементы — не удаляю`);
      for (const profile of inner.profiles ?? []) {
        await this.stopRecipientSharing(profile.id);
        await this.deleteFolderProfile(folder.id, profile.id);
      }
    }
    // Остатки в корне (сбой до перемещения в папку) удаляются с вкладки INFO: в таблице корня
    // на первой странице их может не быть.
    for (const section of ['public', 'draft'] as const) {
      const profiles = await this.readSectionProfiles(section);
      for (const profile of profiles.filter((item) => this.isCaseProfile(item.name))) {
        if (section === 'public') await this.stopRecipientSharing(profile.id);
        await this.uploader.deleteProfileFromInfo(section, profile.id);
      }
    }
    let leftoverFolder = (await this.sharer.openCalIdRoot()).find(
      (folder) => folder.name === data.folderName,
    );
    while (leftoverFolder) {
      await this.sharer.deleteFolderWithMenu(leftoverFolder.id);
      leftoverFolder = (await this.sharer.openCalIdRoot()).find(
        (folder) => folder.name === data.folderName,
      );
    }
    this.newCaseFolderId = undefined;
  }

  /**
   * Cleanup кейса: "Unshare" технику B, удаление профилей и папки кейса, удаление скачанного файла.
   */
  async cleanUpNewReplaceCase(): Promise<void> {
    if (!this.newCaseLoggedIn) return;
    await cleanUpAll([
      () => this.deleteNewReplaceData(),
      () => this.uploader.deleteDownloadedFiles(),
    ]);
    this.newCaseSourceId = undefined;
  }

  /**
   * Сценарий AA-900532-001: техник A подтверждает замену расшаренного профиля на вновь созданный;
   * исходный профиль остаётся в папке владельца и пропадает у техника B.
   * @param fixtures Визард замены на шаге "5. Confirm replacement", сессия техника B и пункт 4.1.
   */
  static async checkReplacedWithNewProfile({
    replaceNewSharedPage: page,
    replaceNewSharedRecipient: recipient,
    expectedResult,
  }: ReplaceNewSharedFixtures): Promise<void> {
    const { expected } = data;
    const { sourceId, folderId } = page.newCaseIds;

    // Шаг 1: "Confirm".
    const replacementPath = data.api.buildReplacement(sourceId);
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
      'замена на новый профиль принята стендом',
      expected.replaced,
    );
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replaced);
    await page.checkElementCount(page.wizardSteps, 0, expected.replaced);

    // Шаг 2: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', data.buttons.ok));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 3: папка кейса в сессии техника A.
    const folderProfiles = await page.openCaseFolder(folderId);
    await page.checkContains(
      folderProfiles.map((item) => item.id),
      sourceId,
      'профили папки кейса в API',
      expected.ownerFolder,
    );
    await page.waitForSlowElement(page.tableRows.first());
    await page.checkVisibility(page.getProfileRowById(sourceId), expected.ownerFolder);

    // Шаг 4: корневая Public-папка Cal ID в сессии техника B.
    const list = await recipient.openCalIdRoot();
    await recipient.checkElementCount(
      recipient.getProfileRow(data.sourceName),
      0,
      expected.recipientRemoved,
    );
    await recipient.checkEqual(
      (list.profiles ?? []).some((item) => item.name === data.sourceName),
      false,
      'исходный профиль в списке корня Cal ID получателя в API',
      expectedResult,
    );
  }
}
