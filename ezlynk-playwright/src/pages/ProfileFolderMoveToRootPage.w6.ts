import { test, type Locator } from '@playwright/test';
import { PROFILE_FOLDER_MOVE_TO_ROOT as data } from '../testdata/profileFolderMoveToRoot.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderMoveModalPage } from './ProfileFolderMoveModalPage.w6.js';

type FolderMoveToRootFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderMoveToRootFixtures.w6.js').test>[2]
>[0];

/**
 * Перемещение папки из вложенной папки в корень Cal ID через окно "MOVE 1 ITEM TO" (кейс AA-900547-001)
 * только через UI: свои строки ищутся прокруткой таблицы с догрузкой порций, id папок читаются из test-id
 * строк, Cleanup удаляет по id только папки, созданные этим прогоном.
 */
export class ProfileFolderMoveToRootPage extends ProfileFolderMoveModalPage {
  /** Id папок этого прогона в порядке удаления: сначала moved (после шага 5 — в корне), затем parent. */
  private readonly caseFolderIds: number[] = [];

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
   * Находит последнюю крошку breadcrumbs — имя открытой папки.
   * @returns Локатор последней крошки.
   */
  get currentFolderCrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит общий индикатор загрузки страницы.
   * @returns Локатор спиннера загрузки.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Дожидается, пока страница догрузит данные: общий индикатор загрузки скрыт.
   */
  async waitForPageLoaded(): Promise<void> {
    await test.step(`Дождаться загрузки страницы [url=${this.page.url()}]`, () =>
      expect(this.loadingSpinner).toBeHidden({ timeout: data.loadingTimeoutMs }));
  }

  /**
   * Находит строку своей папки в таблице текущей папки прокруткой с догрузкой порций.
   * @param name Имя папки.
   * @returns Строка папки.
   */
  async scrollToFolderRow(name: string): Promise<Locator> {
    await this.waitForPageLoaded();
    const row = await this.waitForFolderRow(name);
    await row.first().scrollIntoViewIfNeeded();
    return row;
  }

  /**
   * Открывает подпапку нажатием её имени в таблице текущей папки и дожидается списка, который запросит
   * само приложение.
   * @param name Имя подпапки.
   */
  async openFolderByName(name: string): Promise<void> {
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
      { timeout: data.loadingTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    await test.step(`Дождаться списка подпапки [имя=${name}]`, () => listed);
    await this.waitFor(this.newButton);
    await this.waitForPageLoaded();
  }

  /**
   * Создаёт папку в текущей папке через "+ New" → "Create folder" и запоминает её id из test-id строки.
   * @param name Имя папки (с меткой прогона).
   */
  async createCaseFolder(name: string): Promise<void> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const row = await this.scrollToFolderRow(name);
    this.caseFolderIds.unshift(await this.readFolderId(row.first()));
  }

  /**
   * Выполняет Preconditions: вход техником A, папка parent этого прогона в корне Cal ID, в ней — папка moved;
   * стартовая страница — корень Cal ID с видимой строкой parent. Имена содержат метку прогона.
   */
  async prepareNestedFolders(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.waitForPageLoaded();
    await this.createCaseFolder(data.parentFolderName);
    await this.openFolderByName(data.parentFolderName);
    await this.createCaseFolder(data.movedFolderName);
    await this.openCalIdRoot();
    await this.scrollToFolderRow(data.parentFolderName);
  }

  /**
   * Выполняет Cleanup: удаляет по id через 3dot → "Delete" свои папки moved (если она в корне) и parent;
   * неперемещённая moved удаляется вместе с parent.
   */
  async deleteCaseFolders(): Promise<void> {
    if (this.page.isClosed()) return;
    for (const id of [...this.caseFolderIds]) {
      await this.deleteOwnFolderById(id);
      this.caseFolderIds.splice(this.caseFolderIds.indexOf(id), 1);
    }
  }

  /**
   * Нажимает "Move" окна перемещения и дожидается ответа стенда на запрос, отправленный приложением.
   */
  async submitMove(): Promise<void> {
    const moved = this.startAppResponseWait('POST', data.api.move);
    await this.click(this.moveButton);
    await test.step(`Дождаться перемещения [путь=${data.api.move}]`, () => moved);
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

    // Шаг 6: открыть корневую папку Cal ID (маршрут корня; крошка может показать устаревший список).
    await page.openCalIdRoot();
    await page.waitForPageLoaded();
    await page.scrollToListRow(movedRow);
    await page.checkVisibility(movedRow, expectedResult);
  }
}
