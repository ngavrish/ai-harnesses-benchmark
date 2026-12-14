import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_REPLACE_KEEP_SOURCE as data } from '../testdata/ecuProfileReplaceKeepSource.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';

type ReplaceKeepSourceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReplaceKeepSourceFixtures.js').test>[2]
>[0];

type ListedItem = { id: number; name: string };

type FolderListBody = { profiles?: ListedItem[]; folders?: ListedItem[] };

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Визард "Replace profile" → "Create a new profile" для public-профиля в подпапке
 * "AAT-REAL Folder with content" и подготовка кейса AA-900535-001 (своя копия "AAT-REAL pub 3").
 */
export class EcuProfileReplaceKeepSourcePage extends EcuProfileReplacePage {
  /** Вход выполнен: уборке есть что проверять. */
  private keepSessionReady = false;

  private keepSourceId: number | undefined;

  private keepSubfolderId: number | undefined;

  /** Имя профиля, созданного заменой (поле "Profile name" шага "Adjust profile info"). */
  private createdName = '';

  /**
   * Возвращает идентификатор подпапки "AAT-REAL Folder with content".
   * @returns Идентификатор подпапки.
   */
  get subfolderId(): number {
    if (this.keepSubfolderId === undefined) throw new Error(`Нет папки ${data.subfolderName}`);
    return this.keepSubfolderId;
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит чекбоксы "Use existing file" блоков модулей шага "2. Upload binary files".
   * @returns Локатор чекбоксов.
   */
  get useExistingBoxes(): Locator {
    return this.wizardStep.locator('app-check-box[formcontrolname="useExisting"]');
  }

  /**
   * Находит поле чекбокса "Remove old profile after replacement" шага подтверждения.
   * @returns Локатор поля чекбокса.
   */
  get removeOldCheckbox(): Locator {
    return this.wizardStep.locator('app-check-box[test-id$="_remove_old"] input');
  }

  /**
   * Находит поле "Profile name" шага "4. Adjust profile info".
   * @returns Локатор поля ввода.
   */
  get adjustNameInput(): Locator {
    return this.wizardStep.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит узел дерева папок визарда публикации по имени папки.
   * @param name Имя папки.
   * @returns Локатор узла дерева.
   */
  getPublishTreeItem(name: string): Locator {
    return this.publishStep
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит имя профиля в таблице открытой папки по точному совпадению.
   * @param name Имя профиля.
   * @returns Локатор имени профиля в строке таблицы.
   */
  getFolderProfileName(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"] .profile-name-link')
      .filter({ hasText: formatExactText(name) });
  }

  /**
   * Читает содержимое папки Cal ID через API стенда из браузера с куками сессии.
   * @param list Путь списка API: PUBLIC или DRAFT.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Профили и папки.
   */
  async readFolderList(list: string, folderId?: number): Promise<FolderListBody> {
    const folder = folderId === undefined ? '' : `&folderId=${folderId}`;
    const path = `${list}?${data.api.listQuery}${folder}`;
    return test.step(`Прочитать ответ API стенда [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(`${url}&t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
  }

  /**
   * Находит id подпапки "AAT-REAL Folder with content" и профиля "AAT-REAL pub 3" в ней.
   * @returns Идентификатор профиля "AAT-REAL pub 3".
   */
  async findCaseData(): Promise<number> {
    const root = await this.readFolderList(data.api.publicList);
    const parent = root.folders?.find((folder) => folder.name === data.subfolderParentName);
    if (!parent) throw new Error(`Нет папки ${data.subfolderParentName} в PUBLIC ${data.calId}`);
    const nested = await this.readFolderList(data.api.publicList, parent.id);
    this.keepSubfolderId = nested.folders?.find((folder) => folder.name === data.subfolderName)?.id;
    const content = await this.readFolderList(data.api.publicList, this.subfolderId);
    const template = content.profiles?.find((profile) => profile.name === data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в ${data.subfolderName}`);
    return template.id;
  }

  /**
   * Открывает подпапку "AAT-REAL Folder with content" на вкладке PUBLIC и дожидается её списка.
   */
  async openCaseSubfolder(): Promise<void> {
    const expectedFolder = String(this.subfolderId);
    const listed = this.startSlowResponseWait(
      data.api.publicList,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          url.searchParams.get('folderId') === expectedFolder
        );
      },
      data.apiTimeoutMs,
    );
    await this.openRoute(data.routes.buildPublicFolder(this.subfolderId));
    await this.checkEqual((await listed()).ok(), true, 'список подпапки PUBLIC получен');
  }

  /**
   * Создаёт копию "AAT-REAL pub 3" (попадает в DRAFT) без открытия редактора.
   * @param templateId Идентификатор профиля "AAT-REAL pub 3".
   * @returns Идентификатор копии.
   */
  async createTemplateCopy(templateId: number): Promise<number> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.options.copy);
    await copyName();
    await this.fill(this.copyNameInput, data.sourceName);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Публикует draft-копию в подпапку "AAT-REAL Folder with content": 3dot → "Publish" → папка → "Next" → "Publish".
   * @param id Идентификатор draft-копии.
   */
  async publishToSubfolder(id: number): Promise<void> {
    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.options.publish);
    await this.checkText(this.wizardTitle, data.stepTitles.publishFolder);
    const subfolder = this.getPublishTreeItem(data.subfolderName);
    const collapser = this.getPublishTreeItem(data.subfolderParentName).locator(
      '.item-state .icon-dropdown-icon-collapsed',
    );
    await this.waitFor(subfolder.or(collapser).first());
    if (!(await subfolder.isVisible())) await this.click(collapser);
    await this.click(subfolder.locator('.item-name'));
    await this.checkClass(subfolder, /\bselected\b/);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.publishConfirm);
    const published = this.startApiWait('POST', `/api/ECUProfile/${id}/Publish`);
    await this.click(this.getWizardButton('Publish'));
    await this.checkEqual((await published()).ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля: ждём этот переход.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Проходит визард замены до шага "6. Confirm replacement": "Create a new profile", "Use existing file"
   * во всех блоках модулей, шаги конфигурации, описания и release notes без изменений.
   */
  async openConfirmStep(): Promise<void> {
    await this.selectProfileOption(data.options.replace);
    await this.checkText(this.wizardTitle, data.stepTitles.option);
    await this.checkClass(
      this.wizardStep.locator('app-radio[test-id$="_radio_type-creating"] .dot'),
      /\bchecked\b/,
    );
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.upload);
    await this.waitFor(this.useExistingBoxes.first());
    for (const box of await this.useExistingBoxes.all()) {
      await this.click(box.locator('label'));
      await this.checkCheckbox(box.locator('input'));
    }
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.configuration);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.adjust);
    await this.checkValue(
      this.adjustNameInput,
      new RegExp(`^${formatRegExpText(data.sourceName)}_\\d{8}_\\d{4}$`),
    );
    this.createdName = await this.getInputValue(this.adjustNameInput);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.releaseNotes);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.confirm);
  }

  /**
   * Отбирает профили этого прогона: копию-исходник и профиль, созданный её заменой.
   * @param profiles Профили папки.
   * @returns Профили прогона в порядке списка.
   */
  filterOwnProfiles(profiles: ListedItem[]): ListedItem[] {
    return profiles.filter(
      (profile) =>
        profile.name === data.sourceName || profile.name.startsWith(`${data.sourceName}_`),
    );
  }

  /**
   * Удаляет draft-копию прогона со вкладки INFO через 3dot → "Delete" → "Delete".
   * @param id Идентификатор draft-копии.
   */
  async deleteDraftFromInfo(id: number): Promise<void> {
    await this.openProfileInfo('draft', id);
    await this.selectProfileOption('Delete');
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    await this.checkEqual((await deleted()).ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Cleanup: удаляет из подпапки профиль, созданный заменой, и копию-исходник этого прогона,
   * а также draft-копию, если публикация прервалась; "AAT-REAL pub 3" не трогает.
   */
  async deleteKeepSourceProfiles(): Promise<void> {
    if (!this.keepSessionReady || !isRunName(data.sourceName)) return;
    if (this.keepSubfolderId !== undefined) {
      const { profiles = [] } = await this.readFolderList(data.api.publicList, this.subfolderId);
      const own = this.filterOwnProfiles(profiles);
      if (own.length) await this.openCaseSubfolder();
      // Сначала профиль, созданный заменой, затем исходная копия.
      for (const profile of own.reverse())
        await this.deleteProfileRow(this.getProfileRowById(profile.id));
    }
    const { profiles: drafts = [] } = await this.readFolderList(data.api.draftList);
    for (const profile of this.filterOwnProfiles(drafts))
      await this.deleteDraftFromInfo(profile.id);
  }

  /**
   * Выполняет Preconditions: вход техником A, своя копия "AAT-REAL pub 3" в подпапке
   * "AAT-REAL Folder with content", визард замены открыт на шаге "6. Confirm replacement".
   */
  async prepareKeepSourceCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.publicFolder);
    this.keepSessionReady = true;
    const templateId = await this.findCaseData();
    await this.deleteKeepSourceProfiles();
    const draftId = await this.createTemplateCopy(templateId);
    await this.publishToSubfolder(draftId);
    this.keepSourceId = draftId;
    await this.checkText(this.activeProfileTab, data.infoTab);
    await this.openConfirmStep();
  }

  /**
   * Сценарий AA-900535-001: "Confirm" при выключенном "Remove old profile after replacement" —
   * исходный и новый профиль одновременно в подпапке "AAT-REAL Folder with content".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkReplaceKeepsSource({
    replaceKeepSourcePage: page,
    expectedResult,
  }: ReplaceKeepSourceFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Confirm" при выключенном "Remove old profile after replacement".
    await page.checkCheckbox(page.removeOldCheckbox, { not: true });
    const replaced = page.startApiWait(
      'POST',
      `/api/ECUProfile/${page.keepSourceId}/Replacement/New`,
    );
    await page.click(page.getWizardButton('Confirm'));
    await page.checkEqual((await replaced()).ok(), true, 'замена принята стендом');
    await page.checkText(page.infoModalTitle, data.replacedTitle, expected.replacedModal);
    await page.checkElementCount(page.wizardSteps, 0, expected.replacedModal);

    // Шаг 2: "OK" в окне "Profile is replaced".
    await page.click(page.getModalButton('app-info-modal', 'OK'));
    await page.checkElementCount(page.infoModalTitle, 0, expected.modalClosed);

    // Шаг 3: подпапка "AAT-REAL Folder with content" на вкладке PUBLIC.
    await page.openCaseSubfolder();
    await page.checkVisibility(page.getFolderProfileName(data.sourceName), expected.bothProfiles);
    await page.checkElementCount(
      page.getFolderProfileName(data.sourceName),
      1,
      expected.bothProfiles,
    );
    await page.checkVisibility(page.getFolderProfileName(page.createdName), expectedResult);
  }
}
