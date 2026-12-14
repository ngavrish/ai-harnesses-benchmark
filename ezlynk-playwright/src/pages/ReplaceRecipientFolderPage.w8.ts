import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { REPLACE_RECIPIENT_FOLDER as data } from '../testdata/replaceRecipientFolder.w8.js';
import {
  formatExactText,
  ReplaceRecipientFolderBasePage,
} from './ReplaceRecipientFolderBasePage.js';

type ReplaceRecipientFolderFixtures = Parameters<
  Parameters<typeof import('../testdata/replaceRecipientFolderFixtures.w8.js').test>[2]
>[0];

/** Идентификаторы сущностей техника A, созданных в Preconditions. */
type OwnerIds = {
  sourceId: number;
  replacementId: number;
  sourceFolderId: number;
  replacementFolderId: number;
};

/**
 * Визард "Replace profile" кейса AA-900516-001 в сессии техника A, только через UI. Preconditions: две
 * свои папки, исходный профиль и профиль замены (Copy → Publish → Move) в разных папках, шара исходного
 * профиля технику B и визард замены на шаге "Confirm replacement". Cleanup: "Unshare" технику B,
 * удаление своих профилей и папок этого прогона по id.
 */
export class ReplaceRecipientFolderPage extends ReplaceRecipientFolderBasePage {
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private ownerLoggedIn = false;

  private ownerIds: Partial<OwnerIds> = {};

  /** Профили, созданные этим прогоном (в том числе draft-копии до публикации). */
  private readonly createdProfileIds = new Set<number>();

  /** Папки, созданные этим прогоном. */
  private readonly createdFolderIds = new Set<number>();

  /** Время performance.now() последнего нажатия "Next" визарда замены. */
  private lastNextAt: number | undefined;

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
   * Находит видимый шаг открытого визарда замены или публикации.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит все шаги открытого визарда.
   * @returns Локатор шагов визарда.
   */
  get wizardSteps(): Locator {
    return this.page.locator('app-modal-wizard-step');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит отметку тоггла "Choose from existing profiles".
   * @returns Локатор точки переключателя.
   */
  get existingToggleDot(): Locator {
    return this.wizardStep.locator('app-radio[test-id$="_radio_type-existing"] .dot');
  }

  /**
   * Находит чекбоксы шага "Confirm replacement".
   * @returns Локатор полей чекбоксов.
   */
  get confirmCheckboxes(): Locator {
    return this.wizardStep.locator('app-check-box input[type="checkbox"]');
  }

  /**
   * Находит заголовок информационного окна.
   * @returns Локатор заголовка окна "Profile is replaced".
   */
  get infoModalTitle(): Locator {
    return this.page.locator('app-info-modal .app-modal__content app-modal-title .title');
  }

  /**
   * Находит строку профиля в списке "Replace with".
   * @param name Имя профиля.
   * @returns Локатор строки списка.
   */
  getPickerRow(name: string): Locator {
    return this.wizardStep.locator('app-ecu-profile-picker .list-item').filter({
      has: this.page.locator('.ecu-profile-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Confirm", "Publish").
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get shareWizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит кнопку подвала визарда "NEW SHARE" по тексту.
   * @param text Текст кнопки ("Next", "Share").
   * @returns Локатор кнопки.
   */
  getShareFooterButton(text: string): Locator {
    return this.shareWizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит отображаемый шаг визарда "NEW SHARE".
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.shareWizard.locator('app-modal-wizard-step:not(.hidden-step)');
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
   * Читает время performance.now() страницы.
   * @returns Время в миллисекундах от загрузки документа.
   */
  async readPageTime(): Promise<number> {
    return test.step(`Прочитать время страницы [адрес=${this.page.url()}]`, () =>
      this.page.evaluate(() => performance.now()));
  }

  /**
   * Нажимает "Next" визарда замены не раньше задержки app-button после прошлого "Next":
   * более раннее нажатие стенд игнорирует.
   */
  async submitReplaceNext(): Promise<void> {
    const since = this.lastNextAt;
    if (since !== undefined)
      await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
        this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
          start: since,
          ms: data.buttonClickDelayMs,
        }));
    await this.click(this.getWizardButton(data.buttons.next));
    this.lastNextAt = await this.readPageTime();
  }

  /**
   * Находит id шаблона по строке корня Cal ID: строка ищется прокруткой с догрузкой порций.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM public".
   */
  async findTemplateId(): Promise<number> {
    const id = await this.findRootRowId('profile', data.templateProfileName);
    if (id === undefined) throw new Error(`Нет профиля ${data.templateProfileName} в корне Cal ID`);
    return id;
  }

  /**
   * Создаёт свою папку в корне Cal ID и запоминает её id для Cleanup.
   * @param name Имя папки.
   * @returns Идентификатор папки.
   */
  async createOwnerFolder(name: string): Promise<number> {
    const id = await this.createRootFolder(name);
    this.createdFolderIds.add(id);
    return id;
  }

  /**
   * Создаёт public-профиль: Copy шаблона (копия попадает в DRAFT, id — из ответа на "Create") и Publish
   * в корень PUBLIC. Id копии запоминается сразу для Cleanup.
   * @param templateId Идентификатор шаблона.
   * @param name Имя нового профиля.
   * @returns Идентификатор созданного профиля.
   */
  async createPublicProfile(templateId: number, name: string): Promise<number> {
    await this.openProfileInfo(templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.menu.copy);
    await copyName();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.menu.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, `копирование профиля принято стендом`);
    const { id } = (await response.json()) as { id: number };
    this.createdProfileIds.add(id);
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.infoModalContent, 'detached');

    await this.openProfileInfo(id, 'draft');
    await this.selectProfileOption(data.menu.publish);
    await this.checkText(this.wizardTitle, data.publishTitles.folder);
    await this.click(this.getWizardButton(data.buttons.next));
    await this.checkText(this.wizardTitle, data.publishTitles.confirm);
    const published = this.startApiWait('POST', data.api.buildPublish(id));
    await this.click(this.getWizardButton(data.menu.publish));
    await this.checkEqual((await published()).ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля: ждём этот переход.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitForSlowElement(this.profileMenuButton);
    return id;
  }

  /**
   * Создаёт public-профиль кейса; при сбое стенда (Copy или Publish без ответа) удаляет по id
   * недоделанную копию этого прогона и повторяет один раз.
   * @param templateId Идентификатор шаблона.
   * @param name Имя нового профиля.
   * @returns Идентификатор созданного профиля.
   */
  async createCaseProfile(templateId: number, name: string): Promise<number> {
    const known = new Set(this.createdProfileIds);
    try {
      return await this.createPublicProfile(templateId, name);
    } catch (error) {
      test.info().annotations.push({ type: 'stand-retry', description: `${name}: ${error}` });
      for (const id of [...this.createdProfileIds].filter((item) => !known.has(item))) {
        await this.deleteOwnProfileById(id);
        this.createdProfileIds.delete(id);
      }
      return await this.createPublicProfile(templateId, name);
    }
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
    await this.submitProfileMove(id, folderName);
    return id;
  }

  /**
   * Нажимает "Next" визарда "NEW SHARE" и дожидается ответа стенда, который загружает следующий шаг.
   * @param method HTTP-метод запроса следующего шага.
   * @param path Путь запроса следующего шага.
   */
  async submitShareNext(method: string, path: string): Promise<void> {
    const loaded = this.startApiWait(method, path);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.getShareFooterButton(data.buttons.next));
    await this.checkEqual((await loaded()).ok(), true, `шаг визарда загружен [путь=${path}]`);
  }

  /**
   * Шарит исходный профиль технику B: INFO → 3dot → "Share with technician" → Email → "Next" →
   * Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" → "Share".
   * @param id Идентификатор исходного профиля.
   */
  async submitOwnerShare(id: number): Promise<void> {
    await this.openProfileInfo(id);
    await this.selectProfileOption(data.menu.share);
    const emailInput = this.shareWizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
    await this.waitForSlowElement(emailInput);
    const suggested = this.startApiWait('GET', data.api.technicianEmails);
    await this.fill(emailInput, data.recipientCredentials.email, { sensitive: true });
    await suggested();
    await this.waitFor(
      this.getShareFooterButton(data.buttons.next).and(this.page.locator(':not(.disabled)')),
    );
    await this.submitShareNext('GET', data.api.availableCalIds);
    await this.click(
      this.shareStep.locator('li.state-choose-calId-item').filter({
        has: this.page.locator('.state-choose-calId-item__name', {
          hasText: formatExactText(data.calId),
        }),
      }),
    );
    await this.submitShareNext('POST', data.api.availableProfiles);
    // Визард открыт с INFO исходного профиля: профиль отмечен по умолчанию.
    const row = this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${data.sourceName}"]`,
    );
    await this.waitForSlowElement(row);
    await test.step(`Прокрутить дерево до строки [локатор=${row}]`, () =>
      row.scrollIntoViewIfNeeded());
    await this.checkClass(row, data.checkedClass);
    await this.submitShareNext('POST', data.api.uses);
    // Под параллельной нагрузкой стенд рисует шаг "Add uses" дольше тайм-аута метода fill.
    const addUses = this.shareStep
      .locator('li.state-add-uses-item')
      .filter({
        has: this.page.locator('app-rate-label-name', { hasText: formatExactText(data.rateTag) }),
      })
      .locator('input[formcontrolname="usesToAdd"]');
    await this.waitForSlowElement(addUses);
    await this.fill(addUses, data.addUses);
    const shared = this.startApiWait('POST', data.api.share);
    await this.click(this.getShareFooterButton('Share'));
    await this.checkEqual((await shared()).ok(), true, 'шара технику B принята стендом');
    await this.waitFor(this.shareWizard, 'detached');
  }

  /**
   * Preconditions техника A: вход, две свои папки, исходный профиль в одной, профиль замены в другой
   * и шара исходного профиля технику B.
   */
  async prepareOwnerProfiles(): Promise<void> {
    await this.logIn();
    this.ownerLoggedIn = true;
    const templateId = await this.findTemplateId();
    this.ownerIds.sourceFolderId = await this.createOwnerFolder(data.sourceFolderName);
    this.ownerIds.replacementFolderId = await this.createOwnerFolder(data.replacementFolderName);
    this.ownerIds.sourceId = await this.createFolderProfile(
      templateId,
      data.sourceName,
      data.sourceFolderName,
    );
    this.ownerIds.replacementId = await this.createFolderProfile(
      templateId,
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
    await this.openProfileInfo(sourceId);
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
    await this.submitReplaceNext();
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
    await this.checkElementCount(this.confirmCheckboxes, 2);
    for (const checkbox of await this.confirmCheckboxes.all())
      await this.checkCheckbox(checkbox, { not: true });
  }

  /**
   * Cleanup: "Unshare" в записи техника B на вкладке "TECH-TO-TECH SHARING" и "Stop sharing"
   * в окне "STOP SHARING ECU PROFILE"; без записи техника B ничего не делает.
   * @param id Идентификатор профиля с шарой.
   */
  async stopRecipientSharing(id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfile('public', id, 'sharing'));
    // Число шар — в названии вкладки "TECH-TO-TECH SHARING (N)"; строки рендерятся позже вкладки.
    const tab = this.page.locator('a.tab.active', { hasText: data.sharingTab });
    await this.waitForSlowElement(tab);
    const shares = Number(data.sharingTab.exec(await tab.innerText())?.[1] ?? '0');
    if (!shares) return;
    await this.waitForSlowElement(
      this.page.locator('app-ecu-profile-sharing app-list-item.share-row').first(),
    );
    await this.waitFor(this.globalSpinner, 'hidden');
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
    const stopped = this.startApiWait('DELETE', data.api.buildShares(id));
    await this.click(
      this.stopSharingModal
        .locator('app-button')
        .filter({ hasText: formatExactText(data.stopSharing.button) }),
    );
    await this.checkEqual((await stopped()).ok(), true, 'отмена шары технику B принята стендом');
    await this.waitFor(this.recipientSharingRow, 'detached');
  }

  /**
   * Cleanup техника A: "Unshare" технику B на профиле замены (и на исходном, если замена не прошла),
   * затем удаление своих профилей и папок этого прогона по id.
   */
  async cleanUpOwnerCase(): Promise<void> {
    if (!this.ownerLoggedIn) return;
    const shared = [this.ownerIds.replacementId, this.ownerIds.sourceId].filter(
      (id): id is number => id !== undefined,
    );
    const profiles = [...this.createdProfileIds];
    const folders = [...this.createdFolderIds];
    await cleanUpAll([
      ...shared.map((id) => () => this.stopRecipientSharing(id)),
      ...profiles.map((id) => () => this.deleteOwnProfileById(id)),
      ...folders.map((id) => () => this.deleteOwnFolderById(id)),
    ]);
    this.ownerIds = {};
    this.createdProfileIds.clear();
    this.createdFolderIds.clear();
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
    const replaced = page.startApiWait('POST', data.api.buildReplacement(sourceId, replacementId));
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
    const ownerNames = await page.readFolderNames(replacementFolderId);
    await page.checkContains(
      ownerNames,
      data.replacementName,
      'записи папки владельца на экране',
      expected.ownerFolder,
    );
    await page.checkVisibility(page.getProfileRowById(replacementId), expected.ownerFolder);

    // Шаг 4: папка получателя, где до замены лежал исходный профиль.
    await recipient.waitForReplacementInFolder(data.replacementName);
    const recipientNames = await recipient.openRecipientFolder();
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
      recipientNames,
      [data.replacementName],
      'записи папки получателя на экране',
      expectedResult,
    );
  }
}
