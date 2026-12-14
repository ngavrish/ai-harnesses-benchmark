import { test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_REPLACE_SHARED as data } from '../testdata/ecuProfileReplaceShared.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.w2.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ReplaceSharedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceSharedFixtures.js').test>[2]
>[0];

/** Элемент списка папки Cal ID. */
type ListedItem = { id: number; name: string };

/**
 * Визард "Replace profile" расшаренного технику B профиля кейса AA-900515-001. Preconditions: папка
 * кейса, исходный профиль в ней и профиль замены в корне Cal ID (Copy → Publish), шара исходного
 * профиля технику B и визард замены до шага "4. Add release notes". Cleanup: "Unshare" технику B,
 * удаление профилей и папки кейса через UI.
 */
export class EcuProfileReplaceSharedPage extends EcuProfileReplacePage {
  /** Папки Cal ID, перемещение профиля и визард "NEW SHARE" в той же сессии техника A. */
  readonly sharer: EcuProfileNewSharePage;

  /** Признак входа техником A: без него Cleanup не выполняется. */
  private caseLoggedIn = false;

  private caseFolderId: number | undefined;

  private caseSourceId: number | undefined;

  private caseReplacementId: number | undefined;

  /** Время performance.now() последнего нажатия "Next" визарда замены. */
  private lastNextAt: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.sharer = new EcuProfileNewSharePage(page, repeatIndex);
  }

  /**
   * Возвращает идентификаторы профилей и папки кейса, созданных в Preconditions.
   * @returns Идентификаторы исходного профиля, профиля замены и папки.
   */
  get caseIds(): { sourceId: number; replacementId: number; folderId: number } {
    const sourceId = this.caseSourceId;
    const replacementId = this.caseReplacementId;
    const folderId = this.caseFolderId;
    if (sourceId === undefined || replacementId === undefined || folderId === undefined)
      throw new Error('Профили и папка кейса не созданы');
    return { sourceId, replacementId, folderId };
  }

  /**
   * Находит строки таблицы открытой папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит запись техника B на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор строки шары.
   */
  get recipientSharingRow(): Locator {
    return this.page.locator('app-ecu-profile-sharing app-list-item.share-row').filter({
      has: this.page.locator('.company-name', {
        hasText: formatExactText(data.recipientCompanyName),
      }),
    });
  }

  /**
   * Находит окно "STOP SHARING ECU PROFILE".
   * @returns Локатор окна подтверждения.
   */
  get stopSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Дожидается элемента с увеличенным тайм-аутом: страницы стенда грузятся дольше обычного.
   * @param locator Локатор элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться элемента [локатор=${locator}, мс=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Нажимает "Next" визарда замены не раньше задержки app-button после прошлого "Next":
   * более раннее нажатие стенд игнорирует.
   */
  async submitReplaceNext(): Promise<void> {
    if (this.lastNextAt !== undefined) await this.waitForButtonDelay(this.lastNextAt);
    await this.click(this.getWizardButton(data.buttons.next));
    this.lastNextAt = await this.readPageTime();
  }

  /**
   * Создаёт папку кейса в корне Cal ID через "+ New" → "Create folder".
   * @returns Идентификатор созданной папки.
   */
  async createReplaceSharedFolder(): Promise<number> {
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
  async submitSourceShare(id: number): Promise<void> {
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
   * Preconditions техника A: вход, уборка остатков, папка кейса, исходный профиль в ней, профиль
   * замены в корне Cal ID и шара исходного профиля технику B.
   */
  async prepareSharedSource(): Promise<void> {
    await this.logIn();
    this.caseLoggedIn = true;
    await this.deleteReplaceSharedData();
    const template = findSeededProfile(data.templateProfileName);
    if (!template) throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC`);
    this.caseFolderId = await this.createReplaceSharedFolder();
    this.caseSourceId = await this.createCaseProfile(template.id, data.sourceName);
    // BIN-файлов кейса нет: public-копия переносится в папку кейса через INFO → Move.
    await this.sharer.submitProfileMove(this.caseSourceId, data.folderName);
    this.caseReplacementId = await this.createCaseProfile(template.id, data.replacementName);
    await this.submitSourceShare(this.caseSourceId);
  }

  /**
   * Открывает визард замены исходного профиля и доходит до шага "4. Add release notes":
   * 3dot → "Replace profile" → "Choose from existing profiles" → "Next" → профиль замены → "Next" →
   * "Next" на шаге 3 (на стенде — "Assign tiers to technicians").
   */
  async openReplaceWizardAtNotes(): Promise<void> {
    const { sourceId } = this.caseIds;
    await this.openProfileInfo('public', sourceId);
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.click(this.existingToggleDot);
    await this.checkClass(this.existingToggleDot, /\bchecked\b/);
    this.lastNextAt = undefined;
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
    await this.checkValue(this.wizardNotesInput, /^$/);
  }

  /**
   * Открывает папку кейса и дожидается ответа её списка.
   * @param folderId Идентификатор папки кейса.
   * @returns Профили папки из ответа списка.
   */
  async openCaseFolder(folderId: number): Promise<ListedItem[]> {
    const listed = this.startSlowResponseWait(
      data.api.list,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          url.searchParams.get('folderId') === String(folderId) &&
          response.ok()
        );
      },
      data.slowResponseTimeoutMs,
    );
    await this.openRoute(data.routes.buildFolder(folderId));
    const body = (await (await listed()).json()) as { profiles?: ListedItem[] };
    return body.profiles ?? [];
  }

  /**
   * Cleanup: "Unshare" в записи техника B на вкладке "TECH-TO-TECH SHARING" и "Stop sharing"
   * в окне "STOP SHARING ECU PROFILE"; без записи техника B ничего не делает.
   * @param id Идентификатор профиля с шарой.
   */
  async stopRecipientSharing(id: number): Promise<void> {
    await this.openRoute(data.routes.buildSharing(id));
    // Число шар — в названии вкладки "TECH-TO-TECH SHARING (N)"; строки рендерятся позже вкладки.
    const tab = this.page.locator('a.tab.active', { hasText: data.sharingTab });
    await this.waitForSlowElement(tab);
    const shares = Number(data.sharingTab.exec(await tab.innerText())?.[1] ?? '0');
    if (!shares) return;
    await this.waitForSlowElement(
      this.page.locator('app-ecu-profile-sharing app-list-item.share-row').first(),
    );
    await this.waitFor(this.sharer.globalSpinner, 'hidden');
    if (!(await this.recipientSharingRow.count())) return;
    await this.click(
      this.recipientSharingRow
        .locator('.unshare-button .g-button-link')
        .filter({ hasText: formatExactText(data.stopSharing.unshareLink) }),
    );
    await this.checkText(
      this.stopSharingModal.locator('app-modal-title .title'),
      data.stopSharing.modalTitle,
    );
    const path = data.api.buildShares(id);
    const stopped = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'DELETE' && new URL(response.url()).pathname === path,
      data.slowResponseTimeoutMs,
    );
    await this.click(
      this.stopSharingModal
        .locator('app-button')
        .filter({ hasText: formatExactText(data.stopSharing.button) }),
    );
    await this.checkEqual((await stopped()).ok(), true, 'отмена шары технику B принята стендом');
    await this.waitFor(this.recipientSharingRow, 'detached');
  }

  /**
   * Удаляет профиль из открытой папки кейса через 3dot → "Delete".
   * @param folderId Идентификатор папки кейса.
   * @param id Идентификатор профиля.
   */
  async deleteFolderProfile(folderId: number, id: number): Promise<void> {
    await this.openCaseFolder(folderId);
    const row = this.getProfileRowById(id);
    await this.waitForSlowElement(row);
    await this.deleteProfileRow(row);
  }

  /**
   * Удаляет профили с заданными именами из корня PUBLIC и DRAFT папки Cal ID. Draft, чью публикацию
   * стенд завершает с задержкой, при удалении получает отказ и затем оказывается в PUBLIC, поэтому
   * отказ не прерывает уборку: проход повторяется, пока остатки не исчезнут.
   * @param names Имена удаляемых профилей.
   */
  async deleteRootProfilesNamed(names: string[]): Promise<void> {
    const failures: unknown[] = [];
    for (let pass = 0; pass < data.cleanupPasses; pass += 1) {
      let found = false;
      for (const folder of ['public', 'draft'] as const) {
        const { profiles = [] } = await this.openFolder(folder);
        for (const leftover of profiles.filter((profile) => names.includes(profile.name))) {
          found = true;
          try {
            await this.openFolder(folder);
            const row = this.getProfileRowById(leftover.id);
            await this.waitForSlowElement(row);
            await this.deleteProfileRow(row);
          } catch (error) {
            failures.push(error);
          }
        }
      }
      if (!found) return;
    }
    throw new AggregateError(failures, `Не удалены профили кейса: ${names.join(', ')}`);
  }

  /**
   * Создаёт public-профиль кейса; при сбое стенда (Copy или Publish без ответа) повторяет один раз,
   * предварительно убрав остатки с тем же именем: стенд отклоняет копию с занятым именем.
   * @param templateId Идентификатор шаблона "AAT-REAL ECMTCM public".
   * @param name Имя нового профиля.
   * @returns Идентификатор созданного профиля.
   */
  async createCaseProfile(templateId: number, name: string): Promise<number> {
    try {
      return await this.createPublicProfile(templateId, name);
    } catch (error) {
      test.info().annotations.push({ type: 'stand-retry', description: `${name}: ${error}` });
      await this.deleteRootProfilesNamed([name]);
      return await this.createPublicProfile(templateId, name);
    }
  }

  /**
   * Удаляет профили и папки кейса этого варианта и повтора: профили в папках кейса, в корне
   * PUBLIC и DRAFT по имени, затем пустые папки кейса через 3dot → "Delete".
   */
  async deleteReplaceSharedData(): Promise<void> {
    const names = [data.sourceName, data.replacementName];
    const folders = ((await this.sharer.readCalIdList()).folders ?? []).filter(
      (folder) => folder.name === data.folderName,
    );
    for (const folder of folders) {
      const inner = await this.sharer.readCalIdList(folder.id);
      const foreign = [...(inner.folders ?? []), ...(inner.profiles ?? [])].filter(
        (item) => !names.includes(item.name),
      );
      if (foreign.length)
        throw new Error(`В папке "${folder.name}" лежат чужие элементы — не удаляю`);
      for (const profile of inner.profiles ?? [])
        await this.deleteFolderProfile(folder.id, profile.id);
    }
    await this.deleteRootProfilesNamed(names);
    let leftoverFolder = (await this.sharer.openCalIdRoot()).find(
      (folder) => folder.name === data.folderName,
    );
    while (leftoverFolder) {
      await this.sharer.deleteFolderWithMenu(leftoverFolder.id);
      leftoverFolder = (await this.sharer.openCalIdRoot()).find(
        (folder) => folder.name === data.folderName,
      );
    }
    this.caseFolderId = undefined;
  }

  /**
   * Cleanup кейса: "Unshare" технику B на профиле с шарой, удаление профилей и папки кейса.
   */
  async cleanUpReplaceSharedCase(): Promise<void> {
    if (!this.caseLoggedIn) return;
    // После замены шара технику B лежит на профиле замены, при сбое до замены — на исходном
    // профиле; без записи техника B stopRecipientSharing ничего не делает, поэтому проверяем оба.
    const shared = [this.caseReplacementId, this.caseSourceId].filter(
      (id): id is number => id !== undefined,
    );
    await cleanUpAll([
      ...shared.map((id) => () => this.stopRecipientSharing(id)),
      () => this.deleteReplaceSharedData(),
    ]);
    this.caseSourceId = undefined;
    this.caseReplacementId = undefined;
  }

  /**
   * Сценарий AA-900515-001: техник A завершает визард замены расшаренного профиля существующим
   * профилем; исходный профиль остаётся в папке владельца и пропадает у техника B.
   * @param fixtures Визард замены на шаге "4. Add release notes", сессия техника B и пункт 5.1.
   */
  static async checkReplacedSharedProfile({
    replaceSharedPage: page,
    replaceSharedRecipient: recipient,
    expectedResult,
  }: ReplaceSharedFixtures): Promise<void> {
    const { expected } = data;
    const { sourceId, replacementId, folderId } = page.caseIds;

    // Шаг 1: "Next" с пустым полем Release notes.
    await page.submitReplaceNext();
    await page.checkText(page.wizardTitle, data.stepTitles.confirm, expected.confirmStep);
    // "Remove old profile after replacement" не включается: все чекбоксы шага выключены.
    await page.checkElementCount(page.confirmCheckboxes, 2);
    for (const checkbox of await page.confirmCheckboxes.all())
      await page.checkCheckbox(checkbox, { not: true });

    // Шаг 2: "Confirm" без "Remove old profile after replacement".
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

    // Шаг 3: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', data.buttons.ok));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 4: папка кейса в сессии техника A.
    const folderProfiles = await page.openCaseFolder(folderId);
    await page.checkContains(
      folderProfiles.map((item) => item.id),
      sourceId,
      'профили папки кейса в API',
      expected.ownerFolder,
    );
    await page.waitForSlowElement(page.tableRows.first());
    await page.checkVisibility(page.getProfileRowById(sourceId), expected.ownerFolder);

    // Шаг 5: корневая Public-папка Cal ID в сессии техника B.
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
