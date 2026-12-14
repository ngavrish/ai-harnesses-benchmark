import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_BULK_DELETE as data } from '../testdata/ecuProfileBulkDelete.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.js';

type BulkDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileBulkDeleteFixtures.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Корень Cal ID на вкладке PUBLIC: выбор строк чекбоксами и окно "DELETE N ITEM(S)" (кейс AA-900572-001). */
export class EcuProfileBulkDeletePage extends ProfileFolderCreationPage {
  /** Имена тестовых папок этого прогона: первая удаляется на шаге 3, две другие — на шаге 6. */
  readonly folderNames: string[] = data.folderNames;

  /** Имена папок, созданных тестом в Preconditions (для Cleanup). */
  readonly createdFolders: string[] = [];

  /**
   * Находит все отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит панель действий над выбранными элементами.
   * @returns Локатор панели с текстом "N items selected".
   */
  get actionsBar(): Locator {
    return this.page.locator('.actions-bar');
  }

  /**
   * Находит кнопку с иконкой корзины панели выбранных элементов.
   * @returns Локатор кнопки удаления.
   */
  get deleteActionButton(): Locator {
    return this.actionsBar.locator('.delete-action');
  }

  /**
   * Находит модальное окно удаления (с кнопкой "Delete" в подвале).
   * @returns Локатор окна "DELETE N ITEM(S)".
   */
  get deleteModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-footer app-button', { hasText: data.deleteButton }),
    });
  }

  /**
   * Находит заголовок окна удаления.
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.deleteModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку подвала окна удаления по тексту.
   * @param text Текст кнопки ("Delete", "Cancel").
   * @returns Локатор кнопки.
   */
  getDeleteModalButton(text: string): Locator {
    return this.deleteModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Находит строки папок текущей таблицы по именам.
   * @param names Имена папок.
   * @returns Локатор строк с любым из этих имён.
   */
  getFolderRows(names: string[]): Locator {
    const selector = names
      .map(
        (name) => `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      )
      .join(', ');
    return this.listRows.filter({ has: this.page.locator(selector) });
  }

  /**
   * Находит чекбокс строки папки текущей таблицы.
   * @param name Имя папки.
   * @returns Локатор чекбокса строки.
   */
  getRowCheckbox(name: string): Locator {
    return this.getFolderRow(name).locator('app-check-box');
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит строку папки.
   * @param name Имя папки.
   */
  async scrollToFolderRow(name: string): Promise<void> {
    const row = this.getFolderRow(name);
    // Общая догрузка порций открывает страницу заново, если стенд оборвал запрос порции.
    await this.scrollToListRow(row);
    await test.step(`Прокрутить таблицу до строки папки [папка=${name}]`, async () => {
      await expect(async () => {
        if ((await row.count()) > 0) return;
        const lastRow = this.listRows.last();
        await lastRow.scrollIntoViewIfNeeded();
        const box = await lastRow.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.wheelStepPx);
        await expect(row).toHaveCount(1, { timeout: data.scrollWaitMs });
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Устанавливает чекбоксы у папок текущей таблицы.
   * @param names Имена папок.
   */
  async selectFolders(names: string[]): Promise<void> {
    for (const name of names) {
      await this.scrollToFolderRow(name);
      const checkbox = this.getRowCheckbox(name);
      await this.click(checkbox);
      await this.waitFor(checkbox.locator('.icon.checked'));
    }
  }

  /**
   * Нажимает "Delete" в окне удаления и дожидается запроса удаления и обновлённого списка корня Cal ID.
   * @returns Папки корня из обновлённого списка.
   */
  async confirmDeletion(): Promise<FolderListBody> {
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    const listed = this.waitForFolderList();
    await this.click(this.getDeleteModalButton(data.deleteButton));
    await deleted;
    const response = await test.step(`Дождаться списка папки [путь=${data.api.publicList}]`, () =>
      listed);
    await this.waitFor(this.deleteModal, 'detached');
    return (await response.json()) as FolderListBody;
  }

  /**
   * Отбирает из ответа списка папки с заданными именами.
   * @param body Ответ списка корня Cal ID.
   * @param names Имена папок.
   * @returns Имена найденных папок.
   */
  static filterFolderNames(body: FolderListBody, names: string[]): string[] {
    return (body.folders ?? []).map((folder) => folder.name).filter((name) => names.includes(name));
  }

  /**
   * Создаёт папку в корне Cal ID через "+ New" → "Create folder".
   * @param name Имя папки с меткой прогона.
   */
  async createRootFolder(name: string): Promise<void> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    this.createdFolders.push(name);
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, корень Cal ID на вкладке PUBLIC и три пустые
   * тестовые папки, созданные через "+ New" → "Create folder".
   */
  async prepareBulkDelete(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    for (const name of this.folderNames) await this.createRootFolder(name);
  }

  /**
   * Cleanup: закрывает окно удаления кнопкой "Cancel", если оно осталось открытым.
   */
  async closeDeleteModalIfOpen(): Promise<void> {
    if (!(await this.deleteModal.count())) return;
    await this.click(this.getDeleteModalButton(data.cancelButton));
    await this.waitFor(this.deleteModal, 'detached');
  }

  /**
   * Cleanup: удаляет из корня Cal ID оставшиеся папки этого прогона (после успешного сценария их нет).
   */
  async removeRemainingFolders(): Promise<void> {
    const names = this.createdFolders.filter((name) => isRunName(name));
    if (names.length === 0) return;
    const body = await this.openCalIdRoot();
    for (const name of EcuProfileBulkDeletePage.filterFolderNames(body, names)) {
      await this.scrollToFolderRow(name);
      await this.deleteFolder(name);
    }
  }

  /**
   * Сценарий AA-900572-001: окно удаления показывает количество выбранных элементов ("DELETE 1 ITEM",
   * "DELETE 2 ITEMS"), и "Delete" удаляет одну и затем две папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBulkDelete({
    bulkDeletePage: page,
    expectedResult,
  }: BulkDeleteFixtures): Promise<void> {
    const firstFolders = page.folderNames.slice(0, 1);
    const otherFolders = page.folderNames.slice(1);

    // Шаг 1: чекбокс у папки "AA-900572 folder 1".
    await page.selectFolders(firstFolders);
    await page.checkText(page.actionsBar.locator('.selected-count'), data.singleSelected);

    // Шаг 2: кнопка с иконкой корзины.
    await page.click(page.deleteActionButton);
    await page.checkText(page.deleteModalTitle, data.singleTitle, data.expected.singleOpened);

    // Шаг 3: "Delete" в окне "DELETE 1 ITEM".
    const afterSingle = await page.confirmDeletion();
    await page.checkDeepEqual(
      EcuProfileBulkDeletePage.filterFolderNames(afterSingle, firstFolders),
      [],
      'Папка 1 в обновлённом списке корня Cal ID',
    );
    await page.checkElementCount(page.getFolderRows(firstFolders), 0, data.expected.singleDeleted);

    // Шаг 4: чекбоксы у папок "AA-900572 folder 2" и "AA-900572 folder 3".
    await page.selectFolders(otherFolders);
    await page.checkText(page.actionsBar.locator('.selected-count'), data.multipleSelected);

    // Шаг 5: кнопка с иконкой корзины.
    await page.click(page.deleteActionButton);
    await page.checkText(page.deleteModalTitle, data.multipleTitle, data.expected.multipleOpened);

    // Шаг 6: "Delete" в окне "DELETE 2 ITEMS".
    const afterMultiple = await page.confirmDeletion();
    await page.checkDeepEqual(
      EcuProfileBulkDeletePage.filterFolderNames(afterMultiple, otherFolders),
      [],
      'Папки 2 и 3 в обновлённом списке корня Cal ID',
    );
    await page.checkElementCount(page.getFolderRows(otherFolders), 0, expectedResult);
  }
}
