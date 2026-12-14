import { test, type Download, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_PUBLISH_SUBFOLDER as data } from '../testdata/ecuProfilePublishSubfolder.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileToDraftsSubfolderPage } from './EcuProfileToDraftsSubfolderPage.js';

type PublishSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfilePublishSubfolderFixtures.js').test>[2]
>[0];

type FolderEntry = { id: number; name: string; parentId: number | null };

type BinaryModule = keyof typeof data.badges;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Draft-подпапка с ECM+TCM draft-профилем, визард "Publish" с выбором вложенной PUBLIC-подпапки и
 * чекбоксами файлов, сама PUBLIC-подпапка; подготовка и уборка кейса AA-900470-001.
 */
export class EcuProfilePublishSubfolderPage extends EcuProfileToDraftsSubfolderPage {
  /** Скачанный TCM-файл профиля "AAT-REAL ECMTCM 1". */
  protected tcmDownload: Download | undefined;

  /** Идентификатор draft-профиля кейса (после публикации id не меняется). */
  private publishProfileId: number | undefined;

  /** Идентификатор исходной Draft-подпапки профиля. */
  private sourceDraftFolderId: number | undefined;

  /** Идентификатор выбранной вложенной PUBLIC-подпапки. */
  private targetPublicFolderId: number | undefined;

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор профиля.
   */
  get draftId(): number {
    if (this.publishProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.publishProfileId;
  }

  /**
   * Возвращает идентификатор исходной Draft-подпапки.
   * @returns Идентификатор подпапки.
   */
  get sourceFolderIdValue(): number {
    if (this.sourceDraftFolderId === undefined) throw new Error('Draft-подпапка не создана');
    return this.sourceDraftFolderId;
  }

  /**
   * Возвращает идентификатор выбранной PUBLIC-подпапки.
   * @returns Идентификатор подпапки.
   */
  get publicFolderIdValue(): number {
    if (this.targetPublicFolderId === undefined) throw new Error('PUBLIC-подпапка не создана');
    return this.targetPublicFolderId;
  }

  /**
   * Находит строку профиля кейса в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get profileRow(): Locator {
    return this.getProfileRowById(this.publishProfileId ?? 0);
  }

  /**
   * Находит заголовок видимого шага визарда "Publish".
   * @returns Локатор заголовка шага.
   */
  get publishTitle(): Locator {
    return this.publishStep.locator('app-modal-title .title');
  }

  /**
   * Находит корневую папку Cal ID в дереве визарда "Publish".
   * @returns Локатор элемента дерева.
   */
  get publishRootItem(): Locator {
    return this.publishStep
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит вложенную PUBLIC-подпапку кейса в дереве визарда "Publish".
   * @returns Локатор элемента дерева.
   */
  get publishSubfolderItem(): Locator {
    return this.getTreeItem(this.publishStep, data.publicFolderName);
  }

  /**
   * Находит внутренний флажок чекбокса файла шага "2. Confirm publishing".
   * @param module Модуль файла: ECM или TCM.
   * @returns Локатор input чекбокса.
   */
  getFileCheckboxInput(module: BinaryModule): Locator {
    return this.getFileCheckbox(module).locator('input[type="checkbox"]');
  }

  /**
   * Находит чекбокс файла шага "2. Confirm publishing".
   * @param module Модуль файла: ECM или TCM.
   * @returns Локатор компонента чекбокса.
   */
  getFileCheckbox(module: BinaryModule): Locator {
    return this.publishStep.locator(`app-check-box[test-id$="_include-${module}"]`);
  }

  /**
   * Находит плашки модуля под названием профиля в строке.
   * @param module Модуль плашки: ECM или TCM.
   * @returns Локатор плашек с текстом модуля.
   */
  getModuleBadges(module: BinaryModule): Locator {
    return this.profileRow.locator('.badges-container app-badge').filter({
      hasText: data.badges[module],
    });
  }

  /**
   * Находит опцию дропдауна "+ New" по тексту.
   * @param text Текст опции.
   * @returns Локатор опции.
   */
  getNewMenuOption(text: RegExp): Locator {
    return this.page.locator('.dropdown-container app-context-menu-item').filter({ hasText: text });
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
   * Находит переключатель "DRAFT PROFILE" шага "6. Create as".
   * @returns Локатор переключателя.
   */
  get draftProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_false"]');
  }

  /**
   * Находит id профиля-источника файлов в корне Cal ID на вкладке PUBLIC, листая список страницами API:
   * корень общий для всех вариантов, и профиль бывает за пределами первой страницы таблицы.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  async findSourceProfileId(): Promise<number> {
    const id =
      await test.step(`Прочитать список профилей корня PUBLIC [имя=${data.sourceProfileName}]`, () =>
        this.page.evaluate(
          async ({ path, name, take }) => {
            for (let skip = 0; ; skip += take) {
              const url = `${path}?sortBy=name&sortDir=asc&owner=3&source=3&take=${take}&skip=${skip}`;
              const response = await fetch(url);
              if (!response.ok) throw new Error(`Список PUBLIC: HTTP ${response.status}`);
              const body = (await response.json()) as {
                countTotal?: number;
                profiles?: Array<{ id: number; name: string }>;
              };
              const found = body.profiles?.find((profile) => profile.name === name);
              if (found) return found.id;
              if (skip + take >= (body.countTotal ?? 0)) return undefined;
            }
          },
          { path: data.api.publicList, name: data.sourceProfileName, take: data.listPageSize },
        ));
    if (id === undefined) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC`);
    return id;
  }

  /**
   * Скачивает файл блока вкладки "BINARIES & CONFIGURATIONS" с подтверждением паролем {{TEST_PASSWORD}}.
   * @param calibrationBlock Заголовок блока ("ECM CALIBRATION FILE" или "TCM CALIBRATION FILE").
   * @param fileName Ожидаемое имя файла.
   * @returns Скачанный файл.
   */
  async saveCalibrationFile(calibrationBlock: RegExp, fileName: string): Promise<Download> {
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: calibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.waitFor(this.modalPasswordInput, 'hidden');
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${fileName.replace(/\./g, '\\.')}$`),
      `имя скачанного файла ${fileName}`,
    );
    return download;
  }

  /**
   * Скачивает ECM-файл и затем TCM-файл со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1".
   */
  async saveBinaryFiles(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openRoute(data.routes.publicFolder);
    const sourceId = await this.findSourceProfileId();
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/files`);
    this.ecmDownload = await this.saveCalibrationFile(
      data.ecmFile.calibrationBlock,
      data.ecmFile.name,
    );
    this.tcmDownload = await this.saveCalibrationFile(
      data.tcmFile.calibrationBlock,
      data.tcmFile.name,
    );
  }

  /**
   * Выбирает скачанный TCM-файл в блоке загрузки, дожидается проверки стендом и отвечает "No" на "Is this file OEM?".
   */
  async selectTcmFile(): Promise<void> {
    if (!this.tcmDownload) throw new Error(`Файл ${data.tcmFile.name} не скачан`);
    const buffer = await readFile(await this.tcmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.apiTimeoutMs });
    const validated = this.startSlowResponseWait(
      data.api.validateTcm,
      (response) => new URL(response.url()).pathname === data.api.validateTcm,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.tcmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.tcmFile.name}]`, async () => {
      const fileChooser = await chooser;
      await fileChooser.setFiles({
        name: data.tcmFile.name,
        mimeType: 'application/octet-stream',
        buffer,
      });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка TCM-файла принята стендом');
    await this.click(this.tcmOemNoRadio.locator('label'));
    await this.checkClass(this.tcmOemNoRadio.locator('.dot'), /\bchecked\b/);
  }

  /**
   * Создаёт исходную Draft-подпапку кейса в корне Cal ID на вкладке DRAFT и запоминает её id.
   */
  async createSourceDraftFolder(): Promise<void> {
    await this.openDraftFolder();
    await this.folders.openCreateFolderModal();
    await this.fill(this.folders.folderNameInput, data.draftFolderName);
    const created = this.startApiWait('POST', data.api.createFolder);
    await this.click(this.folders.getFooterButton(data.buttons.create));
    await this.checkEqual((await created()).ok(), true, 'создание Draft-подпапки принято стендом');
    await this.waitFor(this.folders.modal, 'detached');
    [this.sourceDraftFolderId] = await this.readCaseFolderIds('draft', data.draftFolderName);
    if (this.sourceDraftFolderId === undefined)
      throw new Error(`Нет подпапки ${data.draftFolderName}`);
  }

  /**
   * Создаёт вложенную PUBLIC-подпапку кейса в корне Cal ID на вкладке PUBLIC и запоминает её id.
   */
  async createTargetPublicFolder(): Promise<void> {
    await this.folders.openCalIdRoot();
    await this.folders.openCreateFolderModal();
    await this.fill(this.folders.folderNameInput, data.publicFolderName);
    await this.folders.submitFolder();
    await this.waitFor(this.folders.modal, 'detached');
    [this.targetPublicFolderId] = await this.readCaseFolderIds('public', data.publicFolderName);
    if (this.targetPublicFolderId === undefined)
      throw new Error(`Нет подпапки ${data.publicFolderName}`);
  }

  /**
   * Читает id папок кейса с точным именем в корне Cal ID через API списка: таблица и список без параметров
   * отдают только первые 15 элементов, а корень общий для всех вариантов.
   * @param tab Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param name Имя папки с меткой прогона.
   * @returns Идентификаторы папок этого прогона с таким именем.
   */
  async readCaseFolderIds(tab: 'public' | 'draft', name: string): Promise<number[]> {
    const path = data.api.buildList(tab);
    const folders = await test.step(`Прочитать папки корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список папок: HTTP ${response.status}`);
        return ((await response.json()) as { folders?: FolderEntry[] }).folders ?? [];
      }, path));
    return folders
      .filter((f) => isRunName(f.name) && f.name === name && f.parentId === null)
      .map((f) => f.id);
  }

  /**
   * Удаляет папку кейса тем же запросом API, что отправляет окно "DELETE 1 ITEM" (подготовка Cleanup).
   * @param tab Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор папки.
   */
  async deleteCaseFolder(tab: 'public' | 'draft', id: number): Promise<void> {
    const status =
      await test.step(`Отправить запрос удаления папки [вкладка=${tab}, id=${id}]`, () =>
        this.page.evaluate(
          async ({ path, body }) =>
            (
              await fetch(path, {
                method: 'DELETE',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
              })
            ).status,
          { path: data.api.deleteItems, body: data.api.buildDeleteFolder(tab === 'draft', id) },
        ));
    await this.checkEqual(status, 200, `удаление папки ${id} принято стендом`);
  }

  /**
   * Создаёт в исходной Draft-подпапке draft-профиль с ECM- и TCM-файлами через "+ New" → "Create ECU Profile".
   */
  async createDraftProfile(): Promise<void> {
    await this.openDraftFolder(this.sourceFolderIdValue);
    await this.click(this.folders.newButton);
    await this.trackMapConfigs();
    await this.click(this.getNewMenuOption(data.createProfileOption));
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton(data.buttons.next));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    await this.fill(this.activeStep.locator('input[formcontrolname="name"]'), data.profileName);
    await this.click(this.getActiveButton(data.buttons.next));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.oemNoRadio.locator('label'));
    await this.checkClass(this.oemNoRadio.locator('.dot'), /\bchecked\b/);
    await this.selectTcmFile();
    await this.click(this.getActiveButton(data.buttons.next));
    await this.checkText(this.activeTitle, data.stepTitles.configuration);
    // У профиля с ECM и TCM два пункта "No configuration": по одному на модуль.
    await this.checkElementCount(this.noConfigurationItem, 2);
    for (const item of await this.noConfigurationItem.all()) {
      await this.click(item);
      await this.checkClass(item, /\bcheck\b/);
    }
    await this.click(this.getActiveButton(data.buttons.next));
    await this.checkText(this.activeTitle, data.stepTitles.details);
    await this.click(this.getActiveButton(data.buttons.next));
    await this.checkText(this.activeTitle, data.stepTitles.createAs);
    await this.click(this.draftProfileRadio.locator('label'));
    await this.checkClass(this.draftProfileRadio.locator('.dot'), /\bchecked\b/);
    const checkedIcon = this.openInEditorBox.locator('.icon.checked');
    await this.waitFor(this.openInEditorBox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorBox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getActiveButton(data.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание профиля принято стендом');
    this.publishProfileId = ((await response.json()) as { id: number }).id;
    await this.checkUrl(this.page, new RegExp(`/draft/${data.calId}/.*profile/${this.draftId}/`));
  }

  /**
   * Открывает исходную Draft-подпапку и дожидается строки профиля кейса (стартовая страница сценария).
   */
  async openSourceDraftFolder(): Promise<void> {
    const { profiles = [] } = await this.openDraftFolder(this.sourceFolderIdValue);
    await this.checkContains(
      profiles.map((profile) => profile.id),
      this.draftId,
      'профиль кейса в списке исходной Draft-подпапки',
    );
    await this.waitFor(this.profileRow);
  }

  /**
   * Выполняет Preconditions: вход техником A, скачивание ECM- и TCM-файлов, вложенная PUBLIC-подпапка,
   * Draft-подпапка с ECM+TCM draft-профилем и открытая таблица этой Draft-подпапки.
   */
  async preparePublishSubfolderCase(): Promise<void> {
    await this.logIn();
    await this.saveBinaryFiles();
    await this.createTargetPublicFolder();
    await this.createSourceDraftFolder();
    await this.createDraftProfile();
    await this.openSourceDraftFolder();
  }

  /**
   * Закрывает открытый визард "Publish" перезагрузкой страницы (кнопки визарда его не закрывают надёжно).
   */
  async closePublishWizard(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    if (!(await this.publishWizard.count())) return;
    const { pathname, search } = new URL(this.page.url());
    await this.openRoute(`${pathname}${search}`);
    await this.waitFor(this.publishWizard.first(), 'detached');
  }

  /**
   * Cleanup кейса: если профиль опубликован в PUBLIC-подпапку, 3dot строки → "To drafts" → исходная
   * Draft-подпапка → "Confirm".
   */
  async restoreProfileToDrafts(): Promise<void> {
    if (this.publishProfileId === undefined || this.targetPublicFolderId === undefined) return;
    const id = this.publishProfileId;
    const published = await this.readProfileList('public', this.targetPublicFolderId);
    if (!published.some((profile) => profile.id === id)) return;
    await this.openPublicSubfolder(this.targetPublicFolderId);
    await this.openRowMenu(this.profileRow);
    await this.click(this.getMenuItem(data.options.toDrafts));
    await this.checkText(this.draftFolderTitle, data.stepTitles.draftFolderModal);
    const folder = this.getTreeItem(this.draftFolderModal, data.draftFolderName);
    await this.click(folder);
    await this.waitFor(this.getTreeTick(folder));
    const returned = this.startApiWait('POST', data.api.buildReturnToDraft(id));
    await this.click(this.getDraftFolderButton(data.buttons.confirm));
    await this.checkEqual((await returned()).ok(), true, 'перевод профиля в Draft принят стендом');
    await this.waitFor(this.draftFolderHost, 'detached');
  }

  /**
   * Удаляет профили кейса из исходной Draft-подпапки, затем подпапки кейса из корней DRAFT и PUBLIC.
   */
  async deletePublishCaseData(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    if (this.sourceDraftFolderId !== undefined) {
      const { profiles = [] } = await this.openDraftFolder(this.sourceDraftFolderId);
      const own = profiles.filter(
        (profile) => isRunName(profile.name) && profile.name === data.profileName,
      );
      for (const profile of own) await this.deleteProfileRow(this.getProfileRowById(profile.id));
    }
    for (const id of await this.readCaseFolderIds('draft', data.draftFolderName))
      await this.deleteCaseFolder('draft', id);
    for (const id of await this.readCaseFolderIds('public', data.publicFolderName))
      await this.deleteCaseFolder('public', id);
    this.publishProfileId = undefined;
    this.sourceDraftFolderId = undefined;
    this.targetPublicFolderId = undefined;
  }

  /**
   * Выполняет Cleanup: закрывает визард, возвращает профиль в исходную Draft-подпапку, удаляет свои
   * профиль и подпапки, удаляет скачанные файлы.
   */
  async cleanUpPublishSubfolderCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.closePublishWizard(),
      () => this.restoreProfileToDrafts(),
      () => this.deletePublishCaseData(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900470-001: 3dot строки draft-профиля → "Publish" → вложенная PUBLIC-подпапка → "Next" →
   * переключение чекбоксов файлов → "Publish" только с TCM-файлом.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPublishToSubfolder({
    publishSubfolderPage: page,
    expectedResult,
  }: PublishSubfolderFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot в строке draft-профиля.
    await page.openRowMenu(page.profileRow);
    await page.checkVisibility(page.getMenuItem(data.options.publish), expected.dropdown);

    // Шаг 2: опция "Publish"; шаг выбора папки, корень Cal ID выбран и отмечен галочкой.
    await page.click(page.getMenuItem(data.options.publish));
    await page.checkText(
      page.publishTitle,
      data.stepTitles.publishSelectFolder,
      expected.selectFolderStep,
    );
    await page.checkClass(page.publishRootItem, /\bselected\b/, expected.selectFolderStep);
    await page.checkVisibility(page.getTreeTick(page.publishRootItem), expected.selectFolderStep);

    // Шаг 3: вложенная подпапка; галочка переходит от корня к подпапке.
    await page.click(page.publishSubfolderItem);
    await page.checkClass(page.publishSubfolderItem, /\bselected\b/, expected.subfolderSelected);
    await page.checkVisibility(
      page.getTreeTick(page.publishSubfolderItem),
      expected.subfolderSelected,
    );
    await page.checkElementCount(
      page.getTreeTick(page.publishRootItem),
      0,
      expected.subfolderSelected,
    );
    await page.checkElementCount(page.getTreeTick(page.publishStep), 1, expected.subfolderSelected);

    // Шаг 4: "Next"; оба чекбокса включены и изменяемы.
    await page.click(page.getPublishButton(data.buttons.next));
    const nextClickedAt = await page.page.evaluate(() => performance.now());
    await page.checkText(page.publishTitle, data.stepTitles.publishConfirm, expected.confirmStep);
    for (const module of ['ecm', 'tcm'] as const) {
      await page.checkText(
        page.getFileCheckbox(module),
        formatExactText(`${module.toUpperCase()} file`),
        expected.confirmStep,
      );
      await page.checkCheckbox(page.getFileCheckboxInput(module), {}, expected.confirmStep);
      await page.checkAttribute(
        page.getFileCheckboxInput(module),
        'disabled',
        /.*/,
        { not: true },
        expected.confirmStep,
      );
    }

    // Шаг 5: снять "TCM file"; ECM включён и неизменяем.
    await page.click(page.getFileCheckbox('tcm'));
    await page.checkCheckbox(
      page.getFileCheckboxInput('tcm'),
      { not: true },
      expected.tcmUnchecked,
    );
    await page.checkCheckbox(page.getFileCheckboxInput('ecm'), {}, expected.tcmUnchecked);
    await page.checkAttribute(
      page.getFileCheckboxInput('ecm'),
      'disabled',
      /.*/,
      {},
      expected.tcmUnchecked,
    );

    // Шаг 6: снова установить "TCM file"; оба включены и изменяемы.
    await page.click(page.getFileCheckbox('tcm'));
    for (const module of ['ecm', 'tcm'] as const) {
      await page.checkCheckbox(page.getFileCheckboxInput(module), {}, expected.bothChecked);
      await page.checkAttribute(
        page.getFileCheckboxInput(module),
        'disabled',
        /.*/,
        { not: true },
        expected.bothChecked,
      );
    }

    // Шаг 7: снять "ECM file"; TCM включён и неизменяем.
    await page.click(page.getFileCheckbox('ecm'));
    await page.checkCheckbox(
      page.getFileCheckboxInput('ecm'),
      { not: true },
      expected.ecmUnchecked,
    );
    await page.checkCheckbox(page.getFileCheckboxInput('tcm'), {}, expected.ecmUnchecked);
    await page.checkAttribute(
      page.getFileCheckboxInput('tcm'),
      'disabled',
      /.*/,
      {},
      expected.ecmUnchecked,
    );

    // Шаг 8: "Publish" (та же кнопка, что "Next": ранний клик стенд отбрасывает).
    await page.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(page.draftId);
    const published = page.startApiWait('POST', publishPath);
    await page.submitPublish(publishPath);
    const response = await published();
    await test.step(`Дождаться закрытия визарда [локатор=${page.publishWizard}]`, () =>
      page.publishWizard.first().waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
    await page.checkElementCount(page.publishWizard, 0, expected.wizardClosed);

    // Проверка 8.2: публикация в выбранную подпапку; строки нет в исходной Draft-подпапке, профиль в подпапке PUBLIC.
    await page.checkEqual(
      response.ok(),
      true,
      'публикация профиля принята стендом',
      expected.moved,
    );
    await page.checkEqual(
      new URL(response.request().url()).searchParams.get('folderId'),
      String(page.publicFolderIdValue),
      'публикация в выбранную подпапку (folderId)',
      expected.moved,
    );
    await test.step(`Дождаться ухода строки из Draft-подпапки [id=${page.draftId}]`, () =>
      page.profileRow.waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
    await page.checkElementCount(page.profileRow, 0, expected.moved);
    const drafts = await page.readProfileList('draft', page.sourceFolderIdValue);
    await page.checkEqual(
      drafts.some((profile) => profile.id === page.draftId),
      false,
      'профиль в списке исходной Draft-подпапки',
      expected.moved,
    );
    const target = await page.openPublicSubfolder(page.publicFolderIdValue);
    const publicUrl = new RegExp(
      `/list/public/${data.calId}/folder/${page.publicFolderIdValue}(\\?|$)`,
    );
    await page.checkUrl(page.page, publicUrl, {}, expected.moved);
    await page.checkContains(
      (target.profiles ?? []).map((profile) => profile.id),
      page.draftId,
      'профиль в списке выбранной PUBLIC-подпапки',
      expected.moved,
    );
    await page.checkText(
      page.profileRow.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expected.moved,
    );

    // Проверка 8.3: под именем профиля плашка "TCM" и нет плашки "ECM".
    await page.checkElementCount(page.getModuleBadges('ecm'), 0, expected.badges);
    await page.checkElementCount(page.getModuleBadges('tcm'), 1, expectedResult);
  }
}
