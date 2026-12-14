import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_MOVE_MODAL as data } from '../testdata/ecuProfileMoveModal.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';

type MoveModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMoveModalFixtures.js').test>[2]
>[0];

type FolderListBody = {
  folders?: Array<{ id: number; name: string }>;
  profiles?: Array<{ id: number; name: string }>;
};

/** Сколько раз открывать папку, если порция её списка не пришла. */
const PUBLIC_FOLDER_OPEN_ATTEMPTS = 2;

type HierarchyFolder = { id: number; name: string; parentId: number | null };

/** Вкладка INFO профиля "AAT-REAL pub 3", её меню 3dot и окно "MOVE 1 ITEM TO" (кейс AA-900474-001). */
export class EcuProfileMoveModalPage extends EcuProfileCanCommandPage {
  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор кнопки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит окно перемещения с деревом папок.
   * @returns Локатор окна "MOVE 1 ITEM TO".
   */
  get moveModal(): Locator {
    return this.page
      .locator('.modal-adaptive-content-holder')
      .filter({ has: this.page.locator('app-tree') });
  }

  /**
   * Находит заголовок окна перемещения.
   * @returns Локатор заголовка.
   */
  get moveModalTitle(): Locator {
    return this.moveModal.locator('app-modal-title');
  }

  /**
   * Находит имена всех отрисованных узлов дерева окна.
   * @returns Локатор имён узлов дерева.
   */
  get treeItemNames(): Locator {
    return this.moveModal.locator('app-tree-item .item .item-name');
  }

  /**
   * Находит корневой узел дерева — папку Cal ID кейса.
   * @returns Локатор корневого узла.
   */
  get rootTreeItem(): Locator {
    return this.moveModal
      .locator('app-tree-item .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит узел дерева окна по имени папки.
   * @param name Имя папки.
   * @returns Локатор первого узла с таким именем.
   */
  getTreeItem(name: string): Locator {
    return this.moveModal
      .locator('app-tree-item .item:not(.root)')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) })
      .first();
  }

  /**
   * Находит иконку галочки внутри узла дерева.
   * @param item Локатор узла дерева.
   * @returns Локатор иконки галочки.
   */
  getTreeTick(item: Locator): Locator {
    return item.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Находит кнопку "Move" в подвале окна (в любом состоянии).
   * @returns Локатор кнопки "Move".
   */
  get moveButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.moveButtonText });
  }

  /**
   * Находит кнопку "Cancel" в подвале окна.
   * @returns Локатор кнопки "Cancel".
   */
  get cancelButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.cancelButtonText });
  }

  /**
   * Открывает папку PUBLIC Cal ID и догружает прокруткой все порции её списка.
   * @param folderId Идентификатор подпапки; null — корневая папка Cal ID.
   * @returns Папки и профили открытой папки.
   */
  async openPublicFolder(folderId: number | null): Promise<FolderListBody> {
    const expectedFolder = folderId === null ? null : String(folderId);
    for (let attempt = 1; ; attempt += 1) {
      // Слушатель ставится до перехода: загрузка приложения бывает дольше тайм-аута метода.
      const listed = this.page.waitForResponse(
        (response) => {
          const url = new URL(response.url());
          return (
            url.pathname === data.api.publicList &&
            url.searchParams.get('folderId') === expectedFolder &&
            response.ok()
          );
        },
        { timeout: data.listTimeoutMs },
      );
      listed.catch(() => undefined);
      await this.openRoute(
        folderId === null ? data.routes.publicRoot : data.routes.buildFolder(folderId),
      );
      const response: Response =
        await test.step(`Дождаться списка папки [путь=${data.api.publicList}, папка=${expectedFolder}, попытка=${attempt}]`, () =>
          listed);
      const body = (await this.loadFolderRest(
        data.api.publicList,
        (await response.json()) as FolderListBody,
      )) as FolderListBody;
      // Оборванную шлюзом порцию приложение повторно не запрашивает: папка открывается заново.
      if (!this.listIncomplete || attempt >= PUBLIC_FOLDER_OPEN_ATTEMPTS) return body;
    }
  }

  /**
   * Возвращает постоянный id засеянного профиля "AAT-REAL pub 3".
   * @returns Идентификатор профиля.
   */
  findCaseProfileId(): number {
    const profile = findSeededProfile(data.profileName);
    if (!profile) throw new Error(`Нет засеянного профиля ${data.profileName}`);
    return profile.id;
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие вкладки INFO профиля "AAT-REAL pub 3".
   */
  async prepareMoveModalCase(): Promise<void> {
    await this.logIn();
    const profileId = this.findCaseProfileId();
    await this.openRoute(data.routes.buildInfo(profileId));
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выполняет Cleanup: закрывает окно "MOVE 1 ITEM TO" кнопкой "Cancel" без перемещения.
   */
  async closeMoveModalIfOpen(): Promise<void> {
    if (!(await this.moveModal.count())) return;
    await this.click(this.cancelButton);
    await this.waitFor(this.moveModal, 'detached');
  }

  /**
   * Читает имена отрисованных узлов дерева окна перемещения.
   * @returns Имена папок из атрибута title узлов.
   */
  async readTreeNames(): Promise<string[]> {
    return test.step(`Прочитать имена узлов дерева [локатор=${this.treeItemNames}]`, () =>
      this.treeItemNames.evaluateAll((items) =>
        items.map((item) => item.getAttribute('title') ?? ''),
      ));
  }

  /**
   * Сценарий AA-900474-001: окно "MOVE 1 ITEM TO" отмечает текущую подпапку, блокирует "Move" до выбора новой.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMoveModal({
    moveModalPage: page,
    expectedResult,
  }: MoveModalFixtures): Promise<void> {
    const expected = data.expected;

    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getMenuItem(data.moveOption), expected.menu);

    // Шаг 2: опция "Move".
    const hierarchyLoaded = page.waitForResponse(
      page.page,
      (response) =>
        new URL(response.url()).pathname === data.api.hierarchy &&
        response.request().method() === 'GET' &&
        response.ok(),
    );
    await page.click(page.getMenuItem(data.moveOption));
    await page.checkText(page.moveModalTitle, data.moveModalTitle, expected.modal);

    const hierarchy = (await (await hierarchyLoaded).json()) as HierarchyFolder[];
    const hierarchyNames = hierarchy.map((folder) => folder.name);
    const rootFolders = hierarchy.filter((folder) => folder.parentId === null);
    await page.checkVisibility(page.rootTreeItem, expected.tree);
    await page.checkVisibility(
      [
        ...rootFolders.map((folder) => page.getTreeItem(folder.name)),
        page.getTreeItem(data.sourceFolderName),
        page.getTreeItem(data.targetFolderName),
      ],
      expected.tree,
    );
    const treeNames = await page.readTreeNames();
    for (const name of treeNames.filter((item) => item !== data.calId))
      await page.checkContains(hierarchyNames, name, 'подпапки дерева PUBLIC', expected.tree);

    const sourceItem = page.getTreeItem(data.sourceFolderName);
    await page.checkVisibility(page.getTreeTick(sourceItem), expected.currentSelected);
    await page.checkClass(page.moveButton, data.disabledClass, expected.currentSelected);

    // Шаг 3: подпапка "AAT-REAL Target folder".
    const targetItem = page.getTreeItem(data.targetFolderName);
    await page.click(targetItem.locator('.item-name'));
    await page.checkVisibility(page.getTreeTick(targetItem), expected.tickMoved);
    await page.checkElementCount(page.getTreeTick(sourceItem), 0, expected.tickMoved);
    await page.checkClass(page.moveButton, data.enabledClass, expectedResult);
  }
}
