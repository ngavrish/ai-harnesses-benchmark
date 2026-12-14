import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_MOVE_MODAL as data } from '../testdata/ecuProfileMoveModal.w4.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w4.js';

type MoveModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMoveModalFixtures.w4.js').test>[2]
>[0];

type HierarchyFolder = { id: number; name: string; parentId: number | null };

/** Вкладка INFO профиля "AAT-REAL pub 3", её меню 3dot и окно "MOVE 1 ITEM TO" (кейс AA-900474-001). */
export class EcuProfileMoveModalPage extends EcuProfileBinaryDownloadPage {
  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор кнопки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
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
   * Находит строку папки в открытом списке ECU Profiles по имени.
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_folder_id_"]').filter({
      has: this.page.locator(`._is-folder .profile-name-link[title="${name}"]`),
    });
  }

  /**
   * Находит строку профиля в открытом списке ECU Profiles по имени.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
      has: this.page.locator(`.profile-name-link[title="${name}"]`),
    });
  }

  /**
   * Догружает порции списка прокруткой колёсиком над последней строкой, пока не появится нужная строка.
   * При сортировке по имени по убыванию папки идут перед профилями: если ищется папка, а в списке
   * уже видны профили, папки кончились и прокручивать дальше незачем.
   * @param row Искомая строка.
   * @param isFolder true, если ищется строка папки.
   * @returns true, если строка отрисована.
   */
  async scrollToRow(row: Locator, isFolder: boolean): Promise<boolean> {
    const rows = this.page.locator('app-table-body-row');
    const profileRows = this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]');
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      if (isFolder && (await profileRows.count()) > 0) return false;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.scrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().hover();
          await this.page.mouse.wheel(0, data.wheelStepPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.portionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Читает id записи из атрибута test-id её строки.
   * @param row Строка папки или профиля.
   * @returns Идентификатор записи.
   */
  async readRowId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const id = Number(testId.replace(/^\D+/, ''));
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Нет id в test-id строки: ${testId}`);
    return id;
  }

  /**
   * Открывает папку PUBLIC Cal ID с сортировкой по имени по убыванию: папки идут первыми,
   * и строки кейса находятся без перебора всего списка.
   * @param folderId Идентификатор подпапки; null — корневая папка Cal ID.
   */
  async openPublicFolder(folderId: number | null): Promise<void> {
    const path = folderId === null ? data.routes.publicRoot : data.routes.buildFolder(folderId);
    await this.openRoute(`${path}?sortBy=name&sortDir=desc`);
  }

  /**
   * Находит id профиля "AAT-REAL pub 3" по строкам на экране: от корня Cal ID спускается по папке
   * "AAT-REAL Target folder", пока не встретит подпапку "AAT-REAL Folder with content", а в ней — профиль.
   * @returns Идентификатор профиля.
   */
  async findCaseProfileId(): Promise<number> {
    let folderId: number | null = null;
    for (let depth = 0; depth < data.maxFolderDepth; depth += 1) {
      await this.openPublicFolder(folderId);
      const source = this.getFolderRow(data.sourceFolderName);
      if (await this.scrollToRow(source, true)) {
        await this.openPublicFolder(await this.readRowId(source));
        const profile = this.getProfileRow(data.profileName);
        if (await this.scrollToRow(profile, false)) return this.readRowId(profile);
        break;
      }
      const parent = this.getFolderRow(data.targetFolderName);
      if (!(await this.scrollToRow(parent, true))) break;
      folderId = await this.readRowId(parent);
    }
    throw new Error(`Нет профиля ${data.profileName} в папке ${data.sourceFolderName}`);
  }

  /**
   * Выполняет Preconditions: вход техником A и открытие вкладки INFO профиля "AAT-REAL pub 3".
   */
  async prepareMoveModalCase(): Promise<void> {
    await this.logIn();
    const profileId = await this.findCaseProfileId();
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

    // Шаг 2: опция "Move". Дерево окна строится по ответу, который запрашивает само приложение.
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
