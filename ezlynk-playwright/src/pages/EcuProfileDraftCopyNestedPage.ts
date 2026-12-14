import { expect, test, type Locator, type Request, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_DRAFT_COPY_NESTED as data } from '../testdata/ecuProfileDraftCopyNested.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type DraftCopyNestedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftCopyNestedFixtures.js').test>[2]
>[0];

type ListedProfile = { id: number; name: string };

type FolderListBody = {
  folders?: Array<{ id: number; name: string; parentId: number | null }>;
  profiles?: ListedProfile[];
};

/**
 * Проверяет, что запрос — POST копирования профиля в DRAFT.
 * @param request Запрос страницы.
 * @returns true для запроса копирования.
 */
function isCopyRequest(request: Request): boolean {
  return request.method() === 'POST' && new URL(request.url()).pathname === data.api.copyProfile;
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Таблица вложенной Draft-подпапки Cal ID F_SUPERDUTY_1112_67LCA с исходным draft-профилем, меню 3dot его
 * строки, окно "Create a copy" и информационное окно "PROFILE CREATED"; подготовка и уборка кейса AA-900483-001.
 */
export class EcuProfileDraftCopyNestedPage extends EcuProfileCreationPage {
  /** Папки раздела ECU Profiles: создание и удаление папок. */
  readonly folders: ProfileFolderCreationPage;

  /** Идентификатор исходного draft-профиля кейса (копия шаблона во вложенной подпапке). */
  private sourceProfileId: number | undefined;

  /** Идентификатор копии исходного профиля, созданной в тесте. */
  private copyProfileId: number | undefined;

  /** Идентификатор родительской Draft-папки корня Cal ID. */
  private parentFolderId: number | undefined;

  /** Идентификатор вложенной Draft-подпапки с исходным профилем. */
  private nestedFolderId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника и страницей папок.
   * @param page Браузерная страница теста.
   */
  constructor(page: ConstructorParameters<typeof EcuProfileCreationPage>[0]) {
    super(page);
    this.folders = new ProfileFolderCreationPage(page);
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит модальное окно с деревом папок, которое открывает опция "Move".
   * @returns Локатор содержимого окна.
   */
  get moveModal(): Locator {
    return this.page
      .locator('.modal-adaptive-content-holder')
      .filter({ has: this.page.locator('app-tree') });
  }

  /**
   * Находит заголовок окна с деревом папок.
   * @returns Локатор заголовка окна.
   */
  get moveModalTitle(): Locator {
    return this.moveModal.locator('app-modal-title .title');
  }

  /**
   * Находит узел дерева окна "MOVE 1 ITEM TO" по имени папки.
   * @param name Имя папки.
   * @returns Локатор узла дерева.
   */
  getTreeItem(name: string): Locator {
    return this.moveModal
      .locator('app-tree-item .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит кнопку "Move" подвала окна независимо от её активности.
   * @returns Локатор кнопки "Move".
   */
  get moveFooterButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.buttons.move) });
  }

  /**
   * Находит иконку закрытия окна "MOVE 1 ITEM TO".
   * @returns Локатор иконки закрытия.
   */
  get moveCloseButton(): Locator {
    return this.moveModal.locator('app-modal-close-button');
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Читает JSON ответа API стенда из браузера с куками сессии, минуя кэш.
   * @param path Путь API с параметрами запроса.
   * @returns Разобранное тело ответа.
   */
  async fetchStandJson(path: string): Promise<unknown> {
    return test.step(`Прочитать ответ API стенда [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        // Метка времени и no-store исключают кэшированный ответ.
        const separator = url.includes('?') ? '&' : '?';
        const response = await fetch(`${url}${separator}t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
        return (await response.json()) as unknown;
      }, path));
  }

  /**
   * Закрывает окно "MOVE 1 ITEM TO" иконкой закрытия, если подготовка прервалась в нём.
   */
  async closeMoveModal(): Promise<void> {
    if (!(await this.moveModal.isVisible())) return;
    await this.click(this.moveCloseButton);
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Удаляет первую папку с заданным именем в таблице текущей папки через 3dot → "Delete" → "Delete"
   * (вложенные папки удаляются вместе с ней) и ждёт, пока строк с этим именем станет меньше.
   * @param name Имя папки.
   */
  async deleteFolderRow(name: string): Promise<void> {
    const rows = this.folders.getFolderRow(name);
    const remaining = (await rows.count()) - 1;
    const row = rows.first();
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.buttons.delete));
    await this.checkText(this.folders.modal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.folders.getFooterButton(data.buttons.delete));
    await this.checkEqual((await deleted()).ok(), true, `удаление папки принято стендом [${name}]`);
    await this.checkElementCount(rows, Math.max(remaining, 0));
  }

  /**
   * Возвращает идентификатор исходного draft-профиля.
   * @returns Идентификатор профиля.
   */
  get sourceId(): number {
    if (this.sourceProfileId === undefined) throw new Error('Исходный профиль кейса не создан');
    return this.sourceProfileId;
  }

  /**
   * Возвращает идентификатор копии, созданной в тесте.
   * @returns Идентификатор копии.
   */
  get copyId(): number {
    if (this.copyProfileId === undefined) throw new Error('Копия профиля не создана');
    return this.copyProfileId;
  }

  /**
   * Возвращает идентификатор вложенной Draft-подпапки.
   * @returns Идентификатор подпапки.
   */
  get nestedId(): number {
    if (this.nestedFolderId === undefined) throw new Error('Вложенная подпапка не создана');
    return this.nestedFolderId;
  }

  /**
   * Возвращает идентификатор родительской Draft-папки.
   * @returns Идентификатор папки.
   */
  get parentId(): number {
    if (this.parentFolderId === undefined) throw new Error('Родительская папка не создана');
    return this.parentFolderId;
  }

  /**
   * Находит строку исходного draft-профиля в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get sourceRow(): Locator {
    return this.getProfileRowById(this.sourceId);
  }

  /**
   * Находит строку копии в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get copyRow(): Locator {
    return this.getProfileRowById(this.copyId);
  }

  /**
   * Находит кнопку 3dot строки таблицы (появляется при наведении на строку).
   * @param row Локатор строки таблицы.
   * @returns Локатор иконки меню строки.
   */
  getRowMenuButton(row: Locator): Locator {
    return row.locator('app-context-menu .dropdown-icon');
  }

  /**
   * Находит иконку свёрнутого узла дерева, по нажатию которой узел раскрывается.
   * @param item Локатор узла дерева.
   * @returns Локатор иконки свёрнутого состояния.
   */
  getTreeExpander(item: Locator): Locator {
    return item.locator('.item-state .icon-dropdown-icon-collapsed');
  }

  /**
   * Находит окно "Create a copy" с его заголовком.
   * @returns Локатор окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator(data.copyModal).filter({
      has: this.page.locator('app-modal-title .title', { hasText: data.copyModalTitle }),
    });
  }

  /**
   * Находит заголовок "Create a copy" окна копирования: хост окна имеет нулевой размер.
   * @returns Локатор заголовка окна.
   */
  get copyModalTitle(): Locator {
    return this.page
      .locator(`${data.copyModal} app-modal-title .title`)
      .filter({ hasText: data.copyModalTitle });
  }

  /**
   * Находит поле "ECU Profile name" окна "Create a copy".
   * @returns Локатор поля имени копии.
   */
  get copyModalNameInput(): Locator {
    return this.copyModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна "Create a copy".
   * @returns Локатор чекбокса.
   */
  get copyModalCheckbox(): Locator {
    return this.copyModal.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит иконку включённого чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор отмеченной иконки.
   */
  get checkedOpenInEditorIcon(): Locator {
    return this.copyModalCheckbox.locator('.icon.checked');
  }

  /**
   * Находит отрисованную, но не отмеченную иконку чекбокса "Open in editor" окна "Create a copy".
   * @returns Локатор иконки выключенного чекбокса.
   */
  get uncheckedOpenInEditorIcon(): Locator {
    return this.copyModalCheckbox.locator('.icon:not(.checked)');
  }

  /**
   * Находит заголовок информационного окна "PROFILE CREATED".
   * @returns Локатор заголовка.
   */
  get createdModalTitle(): Locator {
    return this.infoModalContent
      .locator('app-modal-title .title')
      .filter({ hasText: data.createdModalTitle });
  }

  /**
   * Находит кнопку "OK" информационного окна "PROFILE CREATED".
   * @returns Локатор кнопки.
   */
  get createdOkButton(): Locator {
    return this.getModalButton(data.infoModal, data.buttons.ok);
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
      data.slowResponseTimeoutMs,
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
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Ставит ожидание дерева Draft-папок Cal ID, которое окно "MOVE 1 ITEM TO" запрашивает при открытии.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDraftHierarchyWait(): () => Promise<Response> {
    return this.startSlowResponseWait(
      data.api.hierarchy,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.hierarchy &&
          url.searchParams.get('calId') === data.calId &&
          url.searchParams.get('isDraft') === 'true'
        );
      },
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Читает профили корня Cal ID или его подпапки через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Профили папки.
   */
  async readProfileList(folder: 'public' | 'draft', folderId?: number): Promise<ListedProfile[]> {
    const body = (await this.fetchStandJson(
      data.api.buildList(folder, folderId),
    )) as FolderListBody;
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
    await this.checkEqual(
      response.ok(),
      true,
      `список папки DRAFT получен [id=${folderId ?? 'root'}]`,
    );
    await this.waitFor(this.folders.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Удаляет из таблицы текущей папки профили кейса этого варианта и повтора по списку папки: исходный профиль
   * и копию (по точному имени или id этого прогона).
   * @param profiles Профили текущей папки из ответа API.
   */
  async deleteListedCaseProfiles(profiles: ListedProfile[] = []): Promise<void> {
    const caseIds = [this.sourceProfileId, this.copyProfileId];
    const caseNames = [data.sourceProfileName, data.copyProfileName];
    // Точное имя с меткой варианта и номером повтора: профили других вариантов не трогаем.
    const caseProfiles = profiles.filter(
      (item) => caseNames.includes(item.name) || caseIds.includes(item.id),
    );
    for (const profile of caseProfiles) {
      const row = this.getProfileRowById(profile.id);
      await this.waitForSlowElement(row);
      await this.deleteProfileRow(row);
    }
  }

  /**
   * Удаляет остатки кейса этого варианта и повтора на вкладке DRAFT: копию и исходный профиль во вложенной
   * и родительской папках и в корне Cal ID, затем родительскую папку (вложенная удаляется вместе с ней).
   */
  async deleteCaseData(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const { folders = [] } = await this.openDraftFolder();
    const parents = folders.filter(
      (folder) => folder.name === data.parentFolderName && folder.parentId === null,
    );
    for (const parent of parents) {
      const parentBody = await this.openDraftFolder(parent.id);
      await this.deleteListedCaseProfiles(parentBody.profiles);
      const nestedFolders = (parentBody.folders ?? []).filter(
        (folder) => folder.name === data.nestedFolderName,
      );
      for (const nested of nestedFolders)
        await this.deleteListedCaseProfiles((await this.openDraftFolder(nested.id)).profiles);
    }
    const draftRoot = await this.openDraftFolder();
    if (parents.length) {
      // Строки таблицы рисуются после ответа списка: без ожидания счёт дублей в deleteFolder будет 0.
      await this.checkElementCount(
        this.folders.getFolderRow(data.parentFolderName),
        parents.length,
      );
      for (let index = 0; index < parents.length; index += 1)
        await this.deleteFolderRow(data.parentFolderName);
    }
    await this.deleteListedCaseProfiles(draftRoot.profiles);
    this.sourceProfileId = undefined;
    this.copyProfileId = undefined;
    this.parentFolderId = undefined;
    this.nestedFolderId = undefined;
  }

  /**
   * Создаёт Draft-папку в открытой папке через "+ New" → "Create folder" и возвращает её id.
   * @param name Имя папки.
   * @param parentId Текущая (родительская) папка; без неё — корень Cal ID.
   * @returns Идентификатор созданной папки.
   */
  async createDraftFolder(name: string, parentId?: number): Promise<number> {
    await this.openDraftFolder(parentId);
    await this.folders.openCreateFolderModal();
    await this.fill(this.folders.folderNameInput, name);
    const created = this.startApiWait('POST', data.api.createFolder);
    const listed = this.startDraftListWait(parentId);
    await this.click(this.folders.getFooterButton(data.buttons.create));
    await this.checkEqual((await created()).ok(), true, `создание папки принято стендом [${name}]`);
    const { folders = [] } = (await (await listed()).json()) as FolderListBody;
    await this.waitFor(this.folders.modal, 'detached');
    const folderId =
      folders.find((folder) => folder.name === name && (folder.parentId ?? undefined) === parentId)
        ?.id ?? (await this.readListedFolderId(this.page, name));
    if (folderId === undefined) throw new Error(`Нет папки ${name} в списке после создания`);
    await this.waitFor(this.folders.getFolderRow(name));
    return folderId;
  }

  /**
   * Создаёт исходный draft-профиль: копия PUBLIC-шаблона через 3dot → "Copy" без открытия редактора
   * (копия ложится в корень DRAFT).
   */
  async copyTemplateProfile(): Promise<void> {
    const template = findSeededProfile(data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${template.id}/info`);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.copy));
    await this.checkEqual((await copyName()).ok(), true, 'имя копии шаблона предложено стендом');
    await this.fill(this.copyNameInput, data.sourceProfileName);
    await this.checkValue(this.copyNameInput, data.sourceProfileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
    const failed = this.page.waitForEvent('requestfailed', {
      predicate: isCopyRequest,
      timeout: data.slowResponseTimeoutMs,
    });
    failed.catch(() => undefined);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    // Стенд иногда обрывает долгий POST копирования (ответа нет, запрос failed), хотя копия создаётся.
    const response = await Promise.race([created(), failed.then(() => undefined)]).catch(
      () => undefined,
    );
    if (!response) {
      this.sourceProfileId = await this.waitForDraftRootProfile(data.sourceProfileName);
      return;
    }
    await this.checkEqual(response.ok(), true, 'копирование шаблона принято стендом');
    this.sourceProfileId = ((await response.json()) as { id: number }).id;
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Дожидается профиля с заданным именем в корне DRAFT (по API списка), когда ответ копирования потерян.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async waitForDraftRootProfile(name: string): Promise<number> {
    return test.step(`Дождаться копии в корне DRAFT по списку [профиль=${name}]`, async () => {
      let id: number | undefined;
      await expect(async () => {
        id = (await this.readProfileList('draft')).find((profile) => profile.name === name)?.id;
        expect(id, `копия ${name} в корне DRAFT ${data.calId}`).toBeDefined();
      }).toPass({ timeout: data.slowResponseTimeoutMs, intervals: [5000] });
      return id as number;
    });
  }

  /**
   * Переносит исходный профиль из корня DRAFT во вложенную подпапку: 3dot строки → "Move" → раскрыть
   * родительскую папку → вложенная подпапка → "Move".
   */
  async submitSourceMoveToNested(): Promise<void> {
    await this.openDraftFolder();
    const hierarchy = this.startDraftHierarchyWait();
    await this.waitForSlowElement(this.sourceRow);
    await this.hover(this.sourceRow);
    await this.click(this.getRowMenuButton(this.sourceRow));
    await this.click(this.getMenuItem(data.options.move));
    await this.checkText(this.moveModalTitle, data.moveModalTitle);
    await hierarchy();
    const nestedItem = this.getTreeItem(data.nestedFolderName);
    await this.click(this.getTreeExpander(this.getTreeItem(data.parentFolderName)));
    await this.waitFor(nestedItem);
    await this.click(nestedItem);
    await this.checkClass(nestedItem, data.selectedClass);
    await this.checkClass(this.moveFooterButton, data.enabledClass);
    const moved = this.startApiWait(
      'POST',
      data.api.buildMoveToFolder(this.sourceId, this.nestedId),
    );
    await this.click(this.moveFooterButton);
    await this.checkEqual((await moved()).ok(), true, 'перемещение исходного профиля принято');
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, родительская Draft-папка с вложенной подпапкой,
   * исходный draft-профиль во вложенной подпапке и открытая таблица этой подпапки со строкой профиля.
   */
  async prepareDraftCopyNestedCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseData();
    this.parentFolderId = await this.createDraftFolder(data.parentFolderName);
    this.nestedFolderId = await this.createDraftFolder(data.nestedFolderName, this.parentFolderId);
    await this.copyTemplateProfile();
    await this.submitSourceMoveToNested();
    await this.openDraftFolder(this.nestedId);
    await this.waitForSlowElement(this.sourceRow);
  }

  /**
   * Выполняет Cleanup: закрывает окно перемещения, если подготовка прервалась в нём, затем удаляет копию,
   * исходный профиль и папки кейса.
   */
  async cleanUpDraftCopyNestedCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([() => this.closeMoveModal(), () => this.deleteCaseData()]);
  }

  /**
   * Нажимает "Create" окна "Create a copy" с предложенным стендом именем и запоминает id созданной копии.
   * @returns Ответ стенда на создание копии.
   */
  async submitCopyCreation(): Promise<Response> {
    // Шаги кейса имя не меняют: копия создаётся с именем по умолчанию "<исходное имя>-copy".
    await this.checkValue(this.copyModalNameInput, data.copyProfileName);
    const created = this.startApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton(data.copyModal, data.buttons.create));
    const response = await created();
    if (response.ok()) this.copyProfileId = ((await response.json()) as { id: number }).id;
    return response;
  }

  /**
   * Сценарий AA-900483-001: 3dot строки draft-профиля во вложенной подпапке → "Copy" → снять "Open in editor"
   * → "Create" → "OK"; копия появляется в той же вложенной Draft-подпапке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCopyInNestedSubfolder({
    draftCopyNestedPage: page,
    expectedResult,
  }: DraftCopyNestedFixtures): Promise<void> {
    const { expected } = data;
    const row = page.sourceRow;

    // Шаг 1: кнопка 3dot в строке исходного профиля; 1.1: в дропдауне есть "Copy".
    await page.hover(row);
    await page.click(page.getRowMenuButton(row));
    await page.checkVisibility(page.getMenuItem(data.options.copy), expected.menu);

    // Шаг 2: опция "Copy"; 2.1: окно "Create a copy".
    const copyName = page.startApiWait('PUT', data.api.copyName);
    await page.click(page.getMenuItem(data.options.copy));
    await page.checkEqual((await copyName()).ok(), true, 'имя копии предложено стендом');
    await page.checkVisibility(page.copyModalTitle, expected.copyModal);

    // Шаг 3: снять чекбокс "Open in editor"; 3.1: выключен.
    await page.waitFor(page.checkedOpenInEditorIcon);
    await page.click(page.copyModalCheckbox);
    await page.checkVisibility(page.uncheckedOpenInEditorIcon, expected.unchecked);

    // Шаг 4: "Create"; 4.1: окно "PROFILE CREATED".
    const response = await page.submitCopyCreation();
    await page.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    await page.checkEqual(
      (response.request().postDataJSON() as { parentECUProfileId?: number }).parentECUProfileId,
      page.sourceId,
      'копия создана из исходного профиля',
    );
    await page.checkVisibility(page.createdModalTitle, expected.created);

    // Шаг 5: "OK"; 5.1: окно закрыто, копия в той же вложенной подпапке (UI и API), не в корне DRAFT.
    await page.click(page.createdOkButton);
    await page.checkElementCount(page.infoModalContent, 0, expected.copied);
    await page.checkUrl(
      page.page,
      data.routes.buildDraftSubfolderUrl(page.nestedId),
      {},
      expected.copied,
    );
    const nestedIds = (await page.readProfileList('draft', page.nestedId)).map(
      (profile) => profile.id,
    );
    await page.checkContains(
      nestedIds,
      page.copyId,
      'копия в списке вложенной Draft-подпапки',
      expected.copied,
    );
    await page.checkContains(
      nestedIds,
      page.sourceId,
      'исходный профиль в списке той же подпапки',
      expected.copied,
    );
    const parent = await page.readProfileList('draft', page.parentId);
    await page.checkEqual(
      parent.some((profile) => profile.id === page.copyId),
      false,
      'копия в списке родительской Draft-папки',
      expected.copied,
    );
    const root = await page.readProfileList('draft');
    await page.checkEqual(
      root.some((profile) => profile.id === page.copyId),
      false,
      'копия в списке корня Cal ID на вкладке DRAFT',
      expected.copied,
    );
    await page.checkVisibility(page.sourceRow, expected.copied);
    await page.checkVisibility(page.copyRow, expected.copied);
    await page.checkText(
      page.copyRow.locator('.profile-name-link'),
      formatExactText(data.copyProfileName),
      expectedResult,
    );
  }
}
