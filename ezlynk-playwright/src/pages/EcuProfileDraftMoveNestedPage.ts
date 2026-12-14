import type { Locator, Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_MOVE_NESTED as data } from '../testdata/ecuProfileDraftMoveNested.js';
import { EcuProfileCopiesDraftRootPage } from './EcuProfileCopiesDraftRootPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type DraftMoveNestedFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDraftMoveNestedFixtures.js').test>[2]
>[0];

type ListedItem = { id: number; name: string };

type FolderListBody = {
  profiles?: ListedItem[];
  folders?: Array<ListedItem & { parentId?: number | null }>;
};

/** Окно, хост которого содержит открытое модальное окно. */
const MODAL = '.modal-adaptive-content-holder';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка DRAFT Cal ID F_SUPERDUTY_1112_67LCA: папки кейса, меню 3dot строки draft-профиля и окно
 * "MOVE 1 ITEM TO"; подготовка и уборка кейса AA-900476-001.
 */
export class EcuProfileDraftMoveNestedPage extends EcuProfileCopiesDraftRootPage {
  private loggedIn = false;

  /** Идентификатор draft-профиля кейса. */
  private caseProfileId: number | undefined;

  /** Идентификатор папки кейса в корне DRAFT. */
  private parentFolderId: number | undefined;

  /** Идентификатор вложенной подпапки кейса. */
  private nestedFolderId: number | undefined;

  /**
   * Находит кнопку "+ New" страницы папки.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create folder" открытого дропдауна "+ New".
   * @returns Локатор опции.
   */
  get createFolderOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(data.createFolderOption) });
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля.
   */
  get folderNameInput(): Locator {
    return this.page.locator(`${MODAL} input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит пункт "Move" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get moveMenuItem(): Locator {
    return this.getMenuItem(data.moveOption);
  }

  /**
   * Находит модальное окно "MOVE 1 ITEM TO".
   * @returns Локатор окна.
   */
  get moveModal(): Locator {
    return this.page.locator(MODAL).filter({
      has: this.page.locator('app-modal-title', { hasText: data.moveModalTitle }),
    });
  }

  /**
   * Находит заголовок окна "MOVE 1 ITEM TO".
   * @returns Локатор заголовка.
   */
  get moveModalTitle(): Locator {
    return this.page.locator(`${MODAL} app-modal-title`).filter({ hasText: data.moveModalTitle });
  }

  /**
   * Находит корневую папку Cal ID в дереве окна перемещения.
   * @returns Локатор корневого узла.
   */
  get moveTreeRoot(): Locator {
    return this.moveModal.locator('app-tree-item .item.root');
  }

  /**
   * Находит кнопку "Move" окна перемещения в любом состоянии.
   * @returns Локатор кнопки.
   */
  get moveButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(data.moveButton) });
  }

  /**
   * Находит активную кнопку "Move" окна перемещения.
   * @returns Локатор активной кнопки.
   */
  get activeMoveButton(): Locator {
    return this.moveButton.and(this.page.locator(':not(.disabled)'));
  }

  /**
   * Находит строку draft-профиля кейса в таблице текущей папки.
   * @returns Локатор строки.
   */
  get caseProfileRow(): Locator {
    return this.getProfileRowById(this.draftProfileId);
  }

  /**
   * Возвращает идентификатор draft-профиля кейса.
   * @returns Идентификатор профиля.
   */
  get draftProfileId(): number {
    if (this.caseProfileId === undefined) throw new Error(`Нет профиля ${data.profileName}`);
    return this.caseProfileId;
  }

  /**
   * Возвращает идентификатор вложенной подпапки кейса.
   * @returns Идентификатор подпапки.
   */
  get nestedId(): number {
    if (this.nestedFolderId === undefined) throw new Error(`Нет папки ${data.nestedFolderName}`);
    return this.nestedFolderId;
  }

  /**
   * Находит узел дерева окна перемещения по имени папки.
   * @param name Имя папки.
   * @returns Локатор узла дерева.
   */
  getTreeItem(name: string): Locator {
    return this.moveModal
      .locator('app-tree-item .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит иконку галочки узла дерева окна перемещения.
   * @param item Узел дерева.
   * @returns Локатор иконки галочки.
   */
  getTreeTick(item: Locator): Locator {
    return item.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Находит строку папки в таблице текущей папки по id.
   * @param id Идентификатор папки.
   * @returns Локатор строки.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_folder_id_${id}"]`);
  }

  /**
   * Открывает корень Cal ID или Draft-подпапку и дожидается списка её содержимого.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID на вкладке DRAFT.
   * @returns Профили и папки из ответа API.
   */
  async openDraftFolder(folderId?: number): Promise<FolderListBody> {
    const expectedFolder = folderId === undefined ? null : String(folderId);
    const listed = this.startSlowResponseWait(
      data.api.draftList,
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.draftList &&
          url.searchParams.get('folderId') === expectedFolder
        );
      },
      data.apiTimeoutMs,
    );
    await this.openRoute(
      folderId === undefined ? data.routes.draftRoot : data.routes.buildDraftFolder(folderId),
    );
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'список папки DRAFT получен');
    await this.waitFor(this.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Читает содержимое корня Cal ID или Draft-подпапки через API стенда без перезагрузки страницы.
   * @param folderId Идентификатор подпапки; без него — корень Cal ID.
   * @returns Профили и папки.
   */
  async readDraftFolder(folderId?: number): Promise<FolderListBody> {
    const folder = folderId === undefined ? '' : `&folderId=${folderId}`;
    return (await this.fetchStandJson(
      `${data.api.draftList}?${data.api.listQuery}${folder}`,
    )) as FolderListBody;
  }

  /**
   * Создаёт папку в открытой папке DRAFT через "+ New" → "Create folder" → "Create".
   * @param name Имя папки.
   * @param parentId Идентификатор открытой подпапки; без него — корень Cal ID.
   * @returns Идентификатор созданной папки.
   */
  async createDraftFolder(name: string, parentId?: number): Promise<number> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.fill(this.folderNameInput, name);
    const created = this.startSlowResponseWait(
      data.api.createFolder,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder,
      data.apiTimeoutMs,
    );
    await this.click(this.getModalButton(`${MODAL} app-modal-footer`, data.createButton));
    await this.checkEqual((await created()).ok(), true, 'создание папки принято стендом');
    await this.waitFor(this.folderNameInput, 'detached');
    const { folders = [] } = await this.readDraftFolder(parentId);
    const folder = folders.find((item) => item.name === name);
    if (!folder) throw new Error(`Папка ${name} не появилась в DRAFT ${data.calId}`);
    await this.waitFor(this.getFolderRowById(folder.id));
    return folder.id;
  }

  /**
   * Удаляет папку открытой таблицы через 3dot → "Delete" → "Delete"; вложенное удаляется вместе с ней.
   * @param id Идентификатор папки.
   */
  async deleteDraftFolder(id: number): Promise<void> {
    const row = this.getFolderRowById(id);
    await this.waitFor(row);
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.page.locator(`${MODAL} app-modal-title`), data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
      data.apiTimeoutMs,
    );
    await this.click(this.getModalButton(`${MODAL} app-modal-footer`, data.deleteOption));
    await this.checkEqual((await deleted()).ok(), true, 'удаление папки принято стендом');
    await this.waitFor(row, 'detached');
  }

  /**
   * Удаляет из корня DRAFT профили и папки кейса этого варианта (содержимое папок — вместе с ними).
   */
  async deleteCaseData(): Promise<void> {
    if (!this.loggedIn) return;
    const root = await this.openDraftFolder();
    const caseFolders = (root.folders ?? []).filter(
      (folder) => folder.name === data.parentFolderName,
    );
    for (const folder of caseFolders) await this.deleteDraftFolder(folder.id);
    // Только свой профиль, по id: корень DRAFT грузится порциями, поиск по имени в первой порции ненадёжен.
    if (this.caseProfileId !== undefined)
      await this.deleteOwnProfileById(this.page, this.caseProfileId);
    this.caseProfileId = undefined;
    this.parentFolderId = undefined;
    this.nestedFolderId = undefined;
  }

  /**
   * Создаёт draft-профиль кейса в корне DRAFT копированием "AAT-REAL pub 5" без редактора.
   */
  async createCaseProfile(): Promise<void> {
    // Все порции корня PUBLIC: записи других тестов могут вытеснить исходный профиль из первой.
    const source = findSeededProfile(data.sourceProfileName);
    const sourceId = this.getKnownProfileId(source?.id, data.sourceProfileName);
    await this.openFolderAtRow('public', this.getProfileRowById(sourceId));
    await this.openRowMenu(sourceId);
    await this.selectCopyOption();
    await this.toggleOpenInEditorOff();
    await this.checkElementCount(this.checkedOpenInEditorIcon, 0);
    this.caseProfileId = await this.createCopy(data.profileName, sourceId);
    await this.waitFor(this.createdModalTitle);
    await this.click(this.createdOkButton);
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, папка кейса с вложенной подпапкой
   * и draft-профиль в корне DRAFT; стартовая страница — корень Cal ID на вкладке DRAFT.
   */
  async prepareDraftMoveNestedCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteCaseData();
    this.parentFolderId = await this.createDraftFolder(data.parentFolderName);
    await this.openDraftFolder(this.parentFolderId);
    this.nestedFolderId = await this.createDraftFolder(data.nestedFolderName, this.parentFolderId);
    await this.createCaseProfile();
    // Корень DRAFT грузится порциями: догружаем до строки профиля кейса.
    await this.openFolderAtRow('draft', this.caseProfileRow);
    await this.waitFor(this.caseProfileRow);
  }

  /**
   * Раскрывает папку кейса в дереве окна перемещения, если вложенная подпапка ещё скрыта.
   */
  async expandParentTreeItem(): Promise<void> {
    const nested = this.getTreeItem(data.nestedFolderName);
    const collapser = this.getTreeItem(data.parentFolderName).locator(
      '.item-state .icon-dropdown-icon-collapsed',
    );
    await this.waitFor(nested.or(collapser));
    if (!(await nested.isVisible())) await this.click(collapser);
    await this.waitFor(nested);
  }

  /**
   * Нажимает "Move" окна перемещения и дожидается ответа стенда о перемещении профиля.
   */
  async submitMove(): Promise<void> {
    const path = data.api.buildMoveToFolder(this.draftProfileId).toLowerCase();
    const moved = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase().startsWith(path),
      data.apiTimeoutMs,
    );
    await this.click(this.activeMoveButton);
    await this.checkEqual((await moved()).ok(), true, 'перемещение профиля принято стендом');
  }

  /**
   * Выполняет Cleanup: если профиль во вложенной подпапке — открывает её, 3dot → "Move", выбирает
   * корневую папку Cal ID и нажимает "Move"; затем удаляет данные кейса.
   */
  async restoreAndDeleteCaseData(): Promise<void> {
    if (this.caseProfileId !== undefined && this.nestedFolderId !== undefined) {
      const { profiles = [] } = await this.openDraftFolder(this.nestedFolderId);
      if (profiles.some((profile) => profile.id === this.caseProfileId)) {
        await this.openRowMenu(this.draftProfileId);
        await this.click(this.moveMenuItem);
        await this.click(this.moveTreeRoot.locator('.item-name').first());
        await this.checkClass(this.moveTreeRoot, /\bselected\b/);
        await this.submitMove();
        await this.waitFor(this.moveModalTitle, 'detached');
      }
    }
    await this.deleteCaseData();
  }

  /**
   * Сценарий AA-900476-001: draft-профиль перемещается из корня Cal ID на вкладке DRAFT во вложенную
   * Draft-подпапку через 3dot → "Move" → окно "MOVE 1 ITEM TO".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftMoveToNested({
    draftMoveNestedPage: page,
    expectedResult,
  }: DraftMoveNestedFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с "Move".
    await page.openRowMenu(page.draftProfileId);
    await page.checkVisibility(page.moveMenuItem, expected.menu);

    // Шаг 2: "Move"; 2.1: окно, корень выбран, "Move" неактивна.
    await page.click(page.moveMenuItem);
    await page.checkVisibility(page.moveModalTitle, expected.modal);
    await page.checkClass(page.moveTreeRoot, /\bselected\b/, expected.modal);
    await page.checkVisibility(page.getTreeTick(page.moveTreeRoot), expected.modal);
    await page.checkClass(page.moveButton, /\bdisabled\b/, expected.modal);

    // Шаг 3: вложенная подпапка; 3.1: галочка у неё, "Move" активна.
    await page.expandParentTreeItem();
    const nestedItem = page.getTreeItem(data.nestedFolderName);
    await page.click(nestedItem.locator('.item-name').first());
    await page.checkClass(nestedItem, /\bselected\b/, expected.nestedSelected);
    await page.checkVisibility(page.getTreeTick(nestedItem), expected.nestedSelected);
    await page.checkVisibility(page.activeMoveButton, expected.nestedSelected);

    // Шаг 4: "Move"; 4.1: окно закрыто.
    await page.submitMove();
    await page.checkElementCount(page.moveModalTitle, 0, expected.closed);

    // 4.2: профиля нет в корне DRAFT, он во вложенной подпапке на вкладке DRAFT.
    await page.checkElementCount(page.caseProfileRow, 0, expectedResult);
    const nested = await page.openDraftFolder(page.nestedId);
    await page.checkContains(
      (nested.profiles ?? []).map((profile) => profile.id),
      page.draftProfileId,
      'профиль в списке вложенной подпапки',
      expectedResult,
    );
    await page.checkUrl(
      page.page,
      data.routes.buildDraftFolderUrl(page.nestedId),
      {},
      expectedResult,
    );
    await page.checkText(page.breadcrumbItems.first(), data.draftBreadcrumb, expectedResult);
    await page.checkText(
      page.breadcrumbLast,
      formatExactText(data.nestedFolderName),
      expectedResult,
    );
    await page.checkText(
      page.getProfileNameLink(page.draftProfileId),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}
