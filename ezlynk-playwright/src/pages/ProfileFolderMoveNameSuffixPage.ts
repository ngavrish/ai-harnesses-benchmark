import { test, type Locator } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_NAME_SUFFIX as data } from '../testdata/profileFolderMoveNameSuffix.js';
import { ProfileFolderMoveToRootPage } from './ProfileFolderMoveToRootPage.js';

type FolderMoveNameSuffixFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveNameSuffixFixtures.js').test>[2]
>[0];

/** Тексты пунктов Expected results одного переноса (шаги 1–5 или 6–10). */
type MoveExpected = {
  table: string;
  menu: string;
  modal: string;
  target: string;
  closed: string;
  gone: string;
};

/** Имена папок кейса с одноимёнными вложенными папками (с меткой прогона). */
export type SameNameFolderNames = {
  targetFolderName: string;
  sourceOneFolderName: string;
  sourceTwoFolderName: string;
  nestedFolderName: string;
};

/** Перенос одноимённых папок в папку, где уже есть папка с тем же именем (кейс AA-900550-001). */
export class ProfileFolderMoveNameSuffixPage extends ProfileFolderMoveToRootPage {
  /**
   * Находит имена папок кейса; подкласс другого кейса переопределяет их.
   * @returns Имена target, source 1, source 2 и вложенной папки.
   */
  protected get folderNames(): SameNameFolderNames {
    return data;
  }

  /**
   * Находит имена корневых папок кейса; подкласс другого кейса может добавить папки-источники.
   * @returns Имена корневых папок в порядке создания.
   */
  protected get rootFolderNames(): string[] {
    const names = this.folderNames;
    return [names.targetFolderName, names.sourceOneFolderName, names.sourceTwoFolderName];
  }

  /** Корневые папки кейса, созданные тестом (для Cleanup). */
  private readonly createdRootFolders: string[] = [];
  /** Id вложенных папок "AA-900550" по имени корневой папки, в которой они созданы. */
  private readonly nestedFolderIds = new Map<string, number>();

  /**
   * Находит строку папки таблицы по id папки.
   * @param folderId Id папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(folderId: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="ecu_folder_id_${folderId}"]`,
    );
  }

  /**
   * Находит ссылку имени в строке папки таблицы по id папки.
   * @param folderId Id папки.
   * @returns Локатор ссылки имени (атрибут title — имя папки).
   */
  getFolderNameLinkById(folderId: number): Locator {
    return this.getFolderRowById(folderId).locator('.profile-name-link');
  }

  /**
   * Находит id вложенной папки "AA-900550", созданной в корневой папке кейса.
   * @param rootName Имя корневой папки кейса.
   * @returns Id вложенной папки.
   */
  getNestedFolderId(rootName: string): number {
    const id = this.nestedFolderIds.get(rootName);
    if (id === undefined) throw new Error(`Не создана вложенная папка в ${rootName}`);
    return id;
  }

  /**
   * Открывает подпапку Cal ID по маршруту и дожидается её списка (подготовка).
   * @param folderId Id подпапки.
   */
  async openFolderById(folderId: number): Promise<void> {
    const listed = this.waitForFolderList(folderId);
    await this.openRoute(data.buildFolderRoute(folderId));
    await test.step(`Дождаться списка подпапки [id=${folderId}]`, () => listed);
    await this.waitFor(this.newButton);
  }

  /**
   * Создаёт папку в текущей папке через "+ New" → "Create folder" и находит её id в обновлённом списке.
   * @param name Имя папки.
   * @param parentId Id текущей подпапки; без него — корень Cal ID.
   * @returns Id созданной папки.
   */
  async createFolderIn(name: string, parentId?: number): Promise<number> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    const { folders = [] } = await this.submitFolder(parentId);
    await this.waitFor(this.modal, 'detached');
    const created = folders.find(
      (folder) => folder.name === name && folder.parentId === (parentId ?? null),
    );
    if (!created) throw new Error(`В списке нет созданной папки ${name}`);
    return created.id;
  }

  /**
   * Выполняет Preconditions: вход техником A; в корне Cal ID папки target, source 1 и source 2,
   * в каждой — папка "AA-900550"; стартовая страница — корень Cal ID с видимой строкой source 1.
   */
  async prepareSameNameFolders(): Promise<void> {
    const names = this.folderNames;
    await this.logIn();
    await this.openCalIdRoot();
    const rootIds = new Map<string, number>();
    for (const name of this.rootFolderNames) {
      rootIds.set(name, await this.createFolderIn(name));
      this.createdRootFolders.push(name);
    }
    for (const [name, id] of rootIds) {
      await this.openFolderById(id);
      this.nestedFolderIds.set(name, await this.createFolderIn(names.nestedFolderName, id));
    }
    await this.openCalIdRoot();
    await this.scrollToFolderRow(names.sourceOneFolderName);
  }

  /**
   * Выполняет Cleanup: удаляет свои корневые папки кейса (вложенные удаляются вместе с ними).
   */
  async deleteCaseFolders(): Promise<void> {
    for (const name of this.createdRootFolders) {
      await this.openCalIdRoot();
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Открывает корневую папку кейса из таблицы корня Cal ID (список корня — свежий, по маршруту).
   * @param name Имя корневой папки кейса.
   */
  async openRootFolder(name: string): Promise<void> {
    await this.openCalIdRoot();
    await this.scrollToFolderRow(name);
    await this.openFolderByName(name);
    await this.checkText(this.currentFolderCrumb, name);
  }

  /**
   * Переносит папку "AA-900550" из открытой папки-источника в target через 3dot → "Move" с проверками шагов.
   * @param expected Тексты пунктов Expected results этого переноса.
   */
  async performNestedMove(expected: MoveExpected): Promise<void> {
    const { nestedFolderName, targetFolderName } = this.folderNames;
    const nestedRow = this.getFolderRow(nestedFolderName);
    const targetItem = this.getTreeItem(targetFolderName);
    await this.checkVisibility(nestedRow, expected.table);

    await this.hover(nestedRow);
    await this.click(this.getFolderMenuButton(nestedFolderName));
    await this.checkVisibility(this.getMenuItem(data.moveOption), expected.menu);

    await this.click(this.getMenuItem(data.moveOption));
    await this.checkText(this.moveModalTitle, data.moveModalTitle, expected.modal);
    await this.checkVisibility([this.rootTreeItem, targetItem], expected.modal);

    await this.click(targetItem.locator('.item-name').first());
    await this.checkClass(targetItem, /\bselected\b/, expected.target);
    await this.checkVisibility(this.getTreeTick(targetItem), expected.target);

    await this.submitMove();
    await this.checkElementCount(this.moveModal, 0, expected.closed);
    await this.checkElementCount(nestedRow, 0, expected.gone);
  }

  /**
   * Читает номер в скобках в конце имени папки из строки таблицы.
   * @param folderId Id папки.
   * @returns Номер в скобках либо NaN, если его нет.
   */
  async readNameSuffix(folderId: number): Promise<number> {
    const title = await this.getFolderNameLinkById(folderId).getAttribute('title');
    const match = data.suffixPattern.exec(title ?? '');
    return match ? Number(match[1]) : Number.NaN;
  }

  /**
   * Сценарий AA-900550-001: две папки "AA-900550" переносятся в target, где уже есть "AA-900550".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderMoveNameSuffix({
    folderPage: page,
    expectedResult,
  }: FolderMoveNameSuffixFixtures): Promise<void> {
    const { expected } = data;
    const originalId = page.getNestedFolderId(data.targetFolderName);
    const firstMovedId = page.getNestedFolderId(data.sourceOneFolderName);
    const secondMovedId = page.getNestedFolderId(data.sourceTwoFolderName);

    // Шаги 1–5: открыть source 1 и перенести "AA-900550" в target.
    await page.openFolderByName(data.sourceOneFolderName);
    await page.checkText(page.currentFolderCrumb, data.sourceOneFolderName);
    await page.performNestedMove({
      table: expected.sourceOneTable,
      menu: expected.sourceOneMenu,
      modal: expected.sourceOneModal,
      target: expected.sourceOneTarget,
      closed: expected.sourceOneClosed,
      gone: expected.sourceOneGone,
    });

    // Шаги 6–10: открыть source 2 и перенести "AA-900550" в target.
    await page.openRootFolder(data.sourceTwoFolderName);
    await page.performNestedMove({
      table: expected.sourceTwoTable,
      menu: expected.sourceTwoMenu,
      modal: expected.sourceTwoModal,
      target: expected.sourceTwoTarget,
      closed: expected.sourceTwoClosed,
      gone: expected.sourceTwoGone,
    });

    // Шаг 11: открыть target.
    await page.openRootFolder(data.targetFolderName);
    await page.checkVisibility(
      [
        page.getFolderRow(data.nestedFolderName),
        page.getFolderRow(data.buildSuffixedName(1)),
        page.getFolderRow(data.buildSuffixedName(2)),
      ],
      expected.targetTable,
    );
    await page.checkAttribute(
      page.getFolderNameLinkById(originalId),
      'title',
      data.nestedFolderName,
      {},
      expected.targetNames,
    );
    await page.checkAttribute(
      page.getFolderNameLinkById(firstMovedId),
      'title',
      data.buildSuffixedName(1),
      {},
      expected.targetNames,
    );
    await page.checkAttribute(
      page.getFolderNameLinkById(secondMovedId),
      'title',
      data.buildSuffixedName(2),
      {},
      expected.targetNames,
    );
    const firstSuffix = await page.readNameSuffix(firstMovedId);
    const secondSuffix = await page.readNameSuffix(secondMovedId);
    await page.checkEqual(
      `${firstSuffix}→${secondSuffix}`,
      '1→2',
      'номера в скобках первой и второй перенесённых папок',
      expected.suffixIncrement,
    );
    await page.checkEqual(
      secondSuffix - firstSuffix,
      1,
      'шаг номера в скобках между переносами',
      expectedResult,
    );
  }
}
