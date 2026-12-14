import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_SUBFOLDER as data } from '../testdata/ecuProfileToDraftsSubfolder.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ToDraftsSubfolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileToDraftsSubfolderFixtures.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type FolderListBody = {
  folders?: Array<{ id: number; name: string; parentId: number | null }>;
  profiles?: Array<{ id: number; name: string }>;
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Таблица исходной PUBLIC-подпапки с public ECU-профилем, меню 3dot строки, окно "SELECT A DRAFT FOLDER"
 * с вложенной Draft-подпапкой и сама Draft-подпапка; подготовка и уборка кейса AA-900473-001.
 */
export class EcuProfileToDraftsSubfolderPage extends EcuProfileCreationPage {
  /** Папки раздела ECU Profiles: создание, открытие и удаление подпапок. */
  readonly folders: ProfileFolderCreationPage;

  /** Идентификатор профиля кейса (копия шаблона; после публикации и перевода в Draft id не меняется). */
  private caseProfileId: number | undefined;

  /** Идентификатор исходной PUBLIC-подпапки профиля кейса. */
  private sourceFolderId: number | undefined;

  /** Идентификатор целевой Draft-подпапки корня Cal ID. */
  private targetFolderId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника и страницей папок.
   * @param page Браузерная страница теста.
   */
  constructor(page: ConstructorParameters<typeof EcuProfileCreationPage>[0]) {
    super(page);
    this.folders = new ProfileFolderCreationPage(page);
  }

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Возвращает идентификатор исходной PUBLIC-подпапки.
   * @returns Идентификатор подпапки.
   */
  get folderId(): number {
    if (this.sourceFolderId === undefined) throw new Error('Исходная подпапка не создана');
    return this.sourceFolderId;
  }

  /**
   * Возвращает идентификатор целевой Draft-подпапки.
   * @returns Идентификатор подпапки.
   */
  get draftFolderId(): number {
    if (this.targetFolderId === undefined) throw new Error('Draft-подпапка не создана');
    return this.targetFolderId;
  }

  /**
   * Находит строку профиля кейса в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get caseRow(): Locator {
    return this.getProfileRowById(this.caseProfileId ?? 0);
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит шаги визарда "Publish" (для ожидания его закрытия).
   * @returns Локатор шагов визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step');
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит компонент окна "SELECT A DRAFT FOLDER".
   * @returns Локатор компонента окна.
   */
  get draftFolderHost(): Locator {
    return this.page.locator('app-move-to-draft-modal');
  }

  /**
   * Находит содержимое окна "SELECT A DRAFT FOLDER".
   * @returns Локатор содержимого окна.
   */
  get draftFolderModal(): Locator {
    return this.draftFolderHost.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна "SELECT A DRAFT FOLDER".
   * @returns Локатор заголовка окна.
   */
  get draftFolderTitle(): Locator {
    return this.draftFolderModal.locator('app-modal-title .title');
  }

  /**
   * Находит папку дерева выбора папки по имени.
   * @param scope Контейнер с деревом папок.
   * @param name Имя папки (для корня — Cal ID).
   * @returns Локатор элемента дерева.
   */
  getTreeItem(scope: Locator, name: string): Locator {
    return scope
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит иконку галочки выбранной папки дерева.
   * @param item Элемент дерева.
   * @returns Локатор иконки галочки.
   */
  getTreeTick(item: Locator): Locator {
    return item.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Находит корневую папку Cal ID в дереве окна "SELECT A DRAFT FOLDER".
   * @returns Локатор элемента дерева.
   */
  get draftRootItem(): Locator {
    return this.draftFolderModal
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит выбранную корневую папку Cal ID в дереве окна "SELECT A DRAFT FOLDER".
   * @returns Локатор выбранного корня.
   */
  get selectedDraftRootItem(): Locator {
    return this.draftFolderModal
      .locator('app-tree .item.root.selected')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит целевую Draft-подпапку кейса в дереве окна "SELECT A DRAFT FOLDER".
   * @returns Локатор элемента дерева.
   */
  get draftSubfolderItem(): Locator {
    return this.getTreeItem(this.draftFolderModal, data.draftFolderName);
  }

  /**
   * Находит кнопку подвала окна "SELECT A DRAFT FOLDER" по тексту.
   * @param text Текст кнопки ("Cancel", "Confirm").
   * @returns Локатор кнопки.
   */
  getDraftFolderButton(text: string): Locator {
    return this.draftFolderModal.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Ставит ожидание ответа API портала заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      data.apiTimeoutMs,
    );
  }

  /**
   * Ставит ожидание списка корня Cal ID на вкладке DRAFT или его подпапки.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID (запрос без folderId).
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDraftListWait(folderId?: number): () => Promise<Response> {
    return this.startSlowResponseWait(
      data.api.draftList,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.draftList &&
          url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId))
        );
      },
      data.apiTimeoutMs,
    );
  }

  /**
   * Дожидается задержки app-button после предыдущего клика: Next и Publish визарда — одна кнопка,
   * и клик раньше clickDelay стенд молча отбрасывает.
   * @param since Время performance.now() страницы сразу после предыдущего клика.
   */
  async waitForButtonClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: data.buttonClickDelayMs },
        { timeout: data.apiTimeoutMs },
      );
    });
  }

  /**
   * Открывает 3dot-меню строки профиля в таблице текущей папки.
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Читает список профилей корня Cal ID или его подпапки через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Профили папки.
   */
  async readProfileList(
    folder: ProfileFolder,
    folderId?: number,
  ): Promise<Array<{ id: number; name: string }>> {
    const path = data.api.buildList(folder, folderId);
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT или его подпапку и дожидается её списка.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Содержимое папки из ответа API.
   */
  async openDraftFolder(folderId?: number): Promise<FolderListBody> {
    const listed = this.startDraftListWait(folderId);
    await this.openRoute(
      folderId === undefined ? data.routes.draftFolder : data.routes.buildDraftSubfolder(folderId),
    );
    const response = await listed();
    await this.checkEqual(response.ok(), true, `список папки DRAFT получен [id=${folderId}]`);
    await this.waitFor(this.folders.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Открывает PUBLIC-подпапку по id и дожидается её списка.
   * @param folderId Идентификатор подпапки.
   * @returns Содержимое подпапки из ответа API.
   */
  async openPublicSubfolder(folderId: number): Promise<FolderListBody> {
    const listed = this.folders.waitForFolderList(folderId);
    await this.openRoute(data.routes.buildPublicSubfolder(folderId));
    const response = await test.step(`Дождаться списка подпапки [id=${folderId}]`, () => listed);
    await this.waitFor(this.folders.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Удаляет из таблицы текущей папки профили кейса этого варианта и повтора по списку папки.
   * @param profiles Профили текущей папки из ответа API.
   */
  async deleteListedCaseProfiles(profiles: FolderListBody['profiles'] = []): Promise<void> {
    // Точное имя с номером повтора: профили других вариантов и повторов не трогаем.
    for (const profile of profiles.filter((item) => item.name === data.profileName))
      await this.deleteProfileRow(this.getProfileRowById(profile.id));
  }

  /**
   * Удаляет из таблицы текущей корневой папки все строки папок с указанным именем (дубли — по одной).
   * @param name Имя папки.
   * @param count Сколько папок с этим именем в корне по ответу API.
   */
  async deleteListedFolders(name: string, count: number): Promise<void> {
    if (!count) return;
    // Строки таблицы рисуются после ответа списка: без ожидания счёт дублей в deleteFolder будет 0.
    await this.checkElementCount(this.folders.getFolderRow(name), count);
    for (let index = 0; index < count; index += 1) await this.folders.deleteFolder(name);
  }

  /**
   * Удаляет профили кейса и подпапки кейса этого варианта и повтора из PUBLIC и DRAFT Cal ID
   * (профили внутри подпапок — до удаления самих подпапок). Так же убираются остатки прерванного прогона:
   * профиль, оставшийся в Draft-подпапке после "To drafts", и обе подпапки кейса.
   */
  async deleteCaseData(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const { folders: publicFolders = [] } = await this.folders.openCalIdRoot();
    const sources = publicFolders.filter(
      (folder) => folder.name === data.folderName && folder.parentId === null,
    );
    for (const folder of sources)
      await this.deleteListedCaseProfiles((await this.openPublicSubfolder(folder.id)).profiles);
    if (sources.length) await this.folders.openCalIdRoot();
    await this.deleteListedFolders(data.folderName, sources.length);
    await this.deleteListedCaseProfiles((await this.openFolder('public')).profiles);

    const { folders: draftFolders = [] } = await this.openDraftFolder();
    const targets = draftFolders.filter(
      (folder) => folder.name === data.draftFolderName && folder.parentId === null,
    );
    for (const folder of targets)
      await this.deleteListedCaseProfiles((await this.openDraftFolder(folder.id)).profiles);
    const draftRoot = await this.openDraftFolder();
    await this.deleteListedFolders(data.draftFolderName, targets.length);
    await this.deleteListedCaseProfiles(draftRoot.profiles);
    this.caseProfileId = undefined;
    this.sourceFolderId = undefined;
    this.targetFolderId = undefined;
  }

  /**
   * Создаёт исходную подпапку кейса в корне Cal ID на вкладке PUBLIC и запоминает её id.
   */
  async createSourceFolder(): Promise<void> {
    await this.folders.openCalIdRoot();
    await this.folders.openCreateFolderModal();
    await this.fill(this.folders.folderNameInput, data.folderName);
    const { folders = [] } = await this.folders.submitFolder();
    await this.waitFor(this.folders.modal, 'detached');
    this.sourceFolderId = folders.find(
      (folder) => folder.name === data.folderName && folder.parentId === null,
    )?.id;
    if (this.sourceFolderId === undefined) throw new Error(`Нет подпапки ${data.folderName}`);
  }

  /**
   * Создаёт целевую подпапку кейса в корне Cal ID на вкладке DRAFT через "+ New" → "Create folder"
   * и запоминает её id.
   */
  async createDraftFolder(): Promise<void> {
    await this.openDraftFolder();
    await this.folders.openCreateFolderModal();
    await this.fill(this.folders.folderNameInput, data.draftFolderName);
    const created = this.startApiWait('POST', data.api.createFolder);
    const listed = this.startDraftListWait();
    await this.click(this.folders.getFooterButton(data.buttons.create));
    await this.checkEqual((await created()).ok(), true, 'создание Draft-подпапки принято стендом');
    const { folders = [] } = (await (await listed()).json()) as FolderListBody;
    await this.waitFor(this.folders.modal, 'detached');
    this.targetFolderId =
      folders.find((folder) => folder.name === data.draftFolderName && folder.parentId === null)
        ?.id ?? (await this.readListedFolderId(this.page, data.draftFolderName));
    if (this.targetFolderId === undefined) throw new Error(`Нет подпапки ${data.draftFolderName}`);
    await this.waitFor(this.folders.getFolderRow(data.draftFolderName));
  }

  /**
   * Создаёт черновую копию PUBLIC-шаблона через 3dot → "Copy" без открытия редактора (копия ложится в DRAFT).
   */
  async copyTemplateProfile(): Promise<void> {
    const template = findSeededProfile(data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${template.id}/info`);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.copy));
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    this.caseProfileId = await this.submitProfileCopy(data.profileName);
  }

  /**
   * Публикует профиль кейса из папки DRAFT в исходную PUBLIC-подпапку: 3dot строки → "Publish" → подпапка →
   * "Next" → "Publish".
   * @param draftFolderId Draft-подпапка, где лежит профиль; без неё — корень Cal ID на вкладке DRAFT.
   */
  async publishToSourceFolder(draftFolderId?: number): Promise<void> {
    await this.openDraftFolder(draftFolderId);
    await this.openRowMenu(this.caseRow);
    await this.click(this.getMenuItem(data.options.publish));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.titles.publishSelectFolder,
    );
    const subfolder = this.getTreeItem(this.publishStep, data.folderName);
    await this.click(subfolder);
    await this.waitFor(this.getTreeTick(subfolder));
    await this.click(this.getPublishButton(data.buttons.next));
    const nextClickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.titles.publishConfirm,
    );
    // Чекбоксы файлов шага подтверждения рисуются позже заголовка; до них "Publish" не реагирует.
    await this.waitFor(this.publishStep.locator('app-check-box input').first(), 'attached');
    await this.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(this.caseId);
    const published = this.startApiWait('POST', publishPath);
    await this.submitPublish(publishPath);
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    await this.checkEqual(
      new URL(response.request().url()).searchParams.get('folderId'),
      String(this.folderId),
      'публикация в исходную подпапку (folderId)',
    );
    await this.waitFor(this.publishWizard.first(), 'detached');
  }

  /**
   * Нажимает "Publish" на шаге подтверждения и убеждается, что запрос публикации ушёл; клик, который
   * стенд молча отбросил, повторяется после задержки кнопки.
   * @param publishPath Путь API публикации профиля кейса.
   */
  async submitPublish(publishPath: string): Promise<void> {
    for (let attempt = 1; attempt <= data.publishClickAttempts; attempt += 1) {
      const sent = this.page
        .waitForRequest(
          (request) =>
            request.method() === 'POST' && new URL(request.url()).pathname === publishPath,
          { timeout: data.publishRequestTimeoutMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.click(this.getPublishButton(data.buttons.publish));
      const isSent = await test.step(`Дождаться запроса публикации [попытка=${attempt}]`, () =>
        sent);
      if (isSent) return;
    }
    throw new Error(
      `Запрос ${publishPath} не отправлен после ${data.publishClickAttempts} нажатий`,
    );
  }

  /**
   * Открывает исходную подпапку и дожидается строки профиля кейса (стартовая страница сценария).
   */
  async openSourceFolder(): Promise<void> {
    await this.openPublicSubfolder(this.folderId);
    await this.waitFor(this.caseRow);
  }

  /**
   * Закрывает окно "SELECT A DRAFT FOLDER" кнопкой "Cancel" без подтверждения, если окно открыто.
   */
  async closeDraftFolderModal(): Promise<void> {
    if (!(await this.draftFolderModal.count())) return;
    await this.click(this.getDraftFolderButton(data.buttons.cancel));
    await this.waitFor(this.draftFolderHost, 'detached');
  }

  /**
   * Cleanup кейса: если профиль в Draft-подпапке или корне DRAFT, публикует его обратно в исходную подпапку.
   */
  async publishBackIfDrafted(): Promise<void> {
    if (this.caseProfileId === undefined || this.sourceFolderId === undefined) return;
    const id = this.caseProfileId;
    if (this.targetFolderId !== undefined) {
      const inSubfolder = await this.readProfileList('draft', this.targetFolderId);
      if (inSubfolder.some((profile) => profile.id === id)) {
        await this.publishToSourceFolder(this.targetFolderId);
        return;
      }
    }
    const drafts = await this.readProfileList('draft');
    if (drafts.some((profile) => profile.id === id)) await this.publishToSourceFolder();
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, исходная PUBLIC-подпапка, Draft-подпапка
   * корня Cal ID, копия шаблона, опубликованная в исходную подпапку, и открытая таблица исходной подпапки.
   */
  async prepareToDraftsSubfolderCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseData();
    await this.createSourceFolder();
    await this.createDraftFolder();
    await this.copyTemplateProfile();
    await this.publishToSourceFolder();
    await this.openSourceFolder();
  }

  /**
   * Выполняет Cleanup: закрывает окно без подтверждения, публикует профиль обратно из DRAFT,
   * удаляет профиль и обе подпапки кейса.
   */
  async cleanUpToDraftsSubfolderCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.closeDraftFolderModal(),
      () => this.publishBackIfDrafted(),
      () => this.deleteCaseData(),
    ]);
  }

  /**
   * Сценарий AA-900473-001: 3dot строки public-профиля → "To drafts" → выбор вложенной Draft-подпапки →
   * "Confirm"; профиль уходит из исходной PUBLIC-подпапки в выбранную Draft-подпапку.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMoveToDraftSubfolder({
    toDraftsSubfolderPage: page,
    expectedResult,
  }: ToDraftsSubfolderFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot в строке профиля.
    await page.openRowMenu(page.caseRow);
    await page.checkVisibility(page.getMenuItem(data.options.toDrafts), expected.dropdown);

    // Шаг 2: опция "To drafts"; корень Cal ID выбран и отмечен галочкой.
    await page.click(page.getMenuItem(data.options.toDrafts));
    await page.checkText(page.draftFolderTitle, data.titles.draftFolderModal, expected.modal);
    await page.checkClass(page.draftRootItem, /\bselected\b/, expected.modal);
    await page.checkVisibility(page.getTreeTick(page.draftRootItem), expected.modal);
    await page.checkElementCount(page.getTreeTick(page.draftFolderModal), 1, expected.modal);

    // Шаг 3: выбор вложенной Draft-подпапки; галочка переходит от корня к подпапке.
    await page.click(page.draftSubfolderItem);
    await page.checkClass(page.draftSubfolderItem, /\bselected\b/, expected.subfolderSelected);
    await page.checkVisibility(
      page.getTreeTick(page.draftSubfolderItem),
      expected.subfolderSelected,
    );
    await page.checkElementCount(page.selectedDraftRootItem, 0, expected.subfolderSelected);
    await page.checkElementCount(
      page.getTreeTick(page.draftRootItem),
      0,
      expected.subfolderSelected,
    );
    await page.checkElementCount(
      page.getTreeTick(page.draftFolderModal),
      1,
      expected.subfolderSelected,
    );

    // Шаг 4: "Confirm" при выбранной Draft-подпапке.
    const returned = page.startApiWait('POST', data.api.buildReturnToDraft(page.caseId));
    await page.click(page.getDraftFolderButton(data.buttons.confirm));
    const response = await returned();
    await page.checkElementCount(page.draftFolderHost, 0, expected.modalClosed);

    // Проверка 4.2: перевод принят в выбранную подпапку; строки нет в исходной подпапке (UI и список API),
    // профиль в выбранной Draft-подпапке.
    await page.checkEqual(
      response.ok(),
      true,
      'перевод профиля в Draft принят стендом',
      expected.moved,
    );
    await page.checkEqual(
      new URL(response.request().url()).searchParams.get('folderId'),
      String(page.draftFolderId),
      'перевод в выбранную Draft-подпапку (folderId)',
      expected.moved,
    );
    await test.step(`Дождаться ухода строки из подпапки [id=${page.caseId}]`, () =>
      page.caseRow.waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
    await page.checkElementCount(page.caseRow, 0, expected.moved);
    const source = await page.readProfileList('public', page.folderId);
    await page.checkEqual(
      source.some((profile) => profile.id === page.caseId),
      false,
      'профиль в списке исходной подпапки PUBLIC',
      expected.moved,
    );
    const draft = await page.openDraftFolder(page.draftFolderId);
    // Внутри папки Cal ID вкладок PUBLIC/DRAFT нет: вкладку "DRAFT (M)" выдают адрес и крошки.
    const draftUrl = new RegExp(`/list/draft/${data.calId}/folder/${page.draftFolderId}(\\?|$)`);
    await page.checkUrl(page.page, draftUrl, {}, expected.moved);
    await page.checkContains(
      (draft.profiles ?? []).map((profile) => profile.id),
      page.caseId,
      'профиль в списке выбранной Draft-подпапки',
      expected.moved,
    );
    await page.checkText(page.breadcrumbItems.first(), data.draftRootBreadcrumb, expected.moved);
    await page.checkVisibility(
      page.breadcrumbItems.filter({ hasText: formatExactText(data.calId) }),
      expected.moved,
    );
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.draftFolderName),
      expected.moved,
    );
    await page.checkText(
      page.caseRow.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}
