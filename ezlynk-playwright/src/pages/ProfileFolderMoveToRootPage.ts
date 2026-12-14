import { test, type Locator } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_TO_ROOT as data } from '../testdata/profileFolderMoveToRoot.js';
import { isRunName } from '../testdata/runData.js';
import { ProfileFolderMoveModalPage } from './ProfileFolderMoveModalPage.js';

type FolderMoveToRootFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveToRootFixtures.js').test>[2]
>[0];

/** Перемещение папки из вложенной папки в корень Cal ID через окно "MOVE 1 ITEM TO" (кейс AA-900547-001). */
export class ProfileFolderMoveToRootPage extends ProfileFolderMoveModalPage {
  /** Папка parent создана тестом (для Cleanup). */
  private parentCreated = false;
  /** Нажата кнопка "Move": папка moved может лежать в корне Cal ID (для Cleanup). */
  private moveSubmitted = false;

  /**
   * Находит иконку галочки выбранного узла дерева окна перемещения.
   * @param item Узел дерева.
   * @returns Локатор иконки галочки.
   */
  getTreeTick(item: Locator): Locator {
    return item.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Находит кнопку "Move" окна перемещения.
   * @returns Локатор кнопки "Move".
   */
  get moveButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: data.moveButtonText });
  }

  /**
   * Находит крошку корневой папки Cal ID в breadcrumbs.
   * @returns Локатор ссылки на корень Cal ID.
   */
  get calIdBreadcrumb(): Locator {
    return this.page
      .locator('app-breadcrumbs a.breadcrumb-item')
      .filter({ hasText: new RegExp(`^\\s*${data.calId}\\s*$`) });
  }

  /**
   * Находит последнюю крошку breadcrumbs — имя открытой папки.
   * @returns Локатор последней крошки.
   */
  get currentFolderCrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Открывает подпапку из таблицы текущей папки и дожидается её списка.
   * @param name Имя подпапки.
   * @returns Id открытой подпапки.
   */
  async openFolderByName(name: string): Promise<number> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === `/api/ECUProfile/list/public/${data.calId}` &&
          url.searchParams.get('folderId') !== null &&
          response.ok()
        );
      },
      { timeout: 60_000 },
    );
    listed.catch(() => undefined);
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    const response = await test.step(`Дождаться списка подпапки [имя=${name}]`, () => listed);
    await this.waitFor(this.newButton);
    return Number(new URL(response.url()).searchParams.get('folderId'));
  }

  /**
   * Выполняет Preconditions: вход техником A, папка parent в корне Cal ID, в ней — папка moved;
   * стартовая страница — корень Cal ID с видимой строкой parent.
   */
  async prepareNestedFolders(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.createRootFolder(data.parentFolderName);
    this.parentCreated = true;
    await this.scrollToFolderRow(data.parentFolderName);
    const parentId = await this.openFolderByName(data.parentFolderName);
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.movedFolderName);
    await this.submitFolder(parentId);
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(data.movedFolderName));
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.parentFolderName);
  }

  /**
   * Выполняет Cleanup: удаляет из корня Cal ID свои папки moved (если перемещена) и parent.
   */
  async deleteCaseFolders(): Promise<void> {
    const names = [
      ...(this.moveSubmitted ? [data.movedFolderName] : []),
      ...(this.parentCreated ? [data.parentFolderName] : []),
    ];
    for (const name of names) {
      await this.openCalIdRoot();
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Нажимает "Move" окна перемещения и дожидается ответа стенда о перемещении.
   */
  async submitMove(): Promise<void> {
    const moved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.move &&
        response.ok(),
    );
    this.moveSubmitted = true;
    await this.click(this.moveButton);
    await moved;
  }

  /**
   * Сценарий AA-900547-001: папка "AA-900547 moved" переносится из "AA-900547 parent" в корень Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderMoveToRoot({
    folderPage: page,
    expectedResult,
  }: FolderMoveToRootFixtures): Promise<void> {
    const { expected } = data;
    const movedRow = page.getFolderRow(data.movedFolderName);

    // Шаг 1: открыть папку "AA-900547 parent".
    await page.openFolderByName(data.parentFolderName);
    await page.checkUrl(page.page, data.folderUrl, {}, expected.parentTable);
    await page.checkText(page.currentFolderCrumb, data.parentFolderName, expected.parentTable);
    await page.checkVisibility(movedRow, expected.parentTable);

    // Шаг 2: 3dot в строке "AA-900547 moved".
    await page.hover(movedRow);
    await page.click(page.getFolderMenuButton(data.movedFolderName));
    await page.checkVisibility(page.getMenuItem(data.moveOption), expected.menu);

    // Шаг 3: опция "Move".
    await page.click(page.getMenuItem(data.moveOption));
    await page.checkText(page.moveModalTitle, data.moveModalTitle, expected.modal);
    await page.checkVisibility(
      [page.rootTreeItem, page.getTreeItem(data.parentFolderName)],
      expected.modal,
    );

    // Шаг 4: корневая папка Cal ID в окне.
    await page.click(page.rootTreeItem.locator('.item-name').first());
    await page.checkClass(page.rootTreeItem, /\bselected\b/, expected.rootSelected);
    await page.checkVisibility(page.getTreeTick(page.rootTreeItem), expected.rootSelected);

    // Шаг 5: кнопка "Move" окна.
    await page.submitMove();
    await page.checkElementCount(page.moveModal, 0, expected.closed);
    await page.checkElementCount(movedRow, 0, expected.goneFromParent);

    // Шаг 6: открыть корневую папку Cal ID.
    const rootListed = page.waitForFolderList();
    await page.click(page.calIdBreadcrumb);
    const rootResponse = await test.step(`Дождаться списка корня [CalId=${data.calId}]`, () =>
      rootListed);
    const { folders = [] } = (await rootResponse.json()) as {
      folders?: Array<{ name: string; parentId: number | null }>;
    };
    const ownFolders = folders.filter((folder) => isRunName(folder.name)).map((f) => f.name);
    await test.step(`Прочитать свои папки корня [папки=${ownFolders.join('; ')}]`, () =>
      Promise.resolve());
    await page.scrollToFolderRow(data.movedFolderName);
    await page.checkVisibility(movedRow, expectedResult);
  }
}
