import { test, type Locator, type Response } from '@playwright/test';
import { PROFILE_FOLDER_CREATION as data } from '../testdata/profileFolderCreation.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.w7.js';

type FolderCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderCreationFixtures.w7.js').test>[2]
>[0];

type FolderListBody = { folders?: Array<{ id: number; name: string; parentId: number | null }> };

/** Папки раздела "ECU Profiles": "+ New" → "Create folder", открытие подпапки и удаление через 3dot. */
export class ProfileFolderCreationPage extends EcuProfileCanCommandPage {
  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию "Create folder" открытого дропдауна "+ New".
   * @returns Локатор опции дропдауна.
   */
  get createFolderOption(): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: new RegExp(`^\\s*${data.createFolderOption}\\s*$`) });
  }

  /**
   * Находит открытое модальное окно.
   * @returns Локатор содержимого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок модального окна "Create folder".
   * @returns Локатор заголовка с текстом "Create folder".
   */
  get createFolderTitle(): Locator {
    return this.modal.locator('app-modal-title').filter({ hasText: data.modalTitle });
  }

  /**
   * Находит поле "Folder name" модального окна.
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.modal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  getFooterButton(text: string): Locator {
    return this.getModalButton('.modal-adaptive-content-holder app-modal-footer', text);
  }

  /**
   * Находит ссылку имени в первой строке таблицы текущей папки.
   * @returns Локатор имени первой строки.
   */
  get firstRowName(): Locator {
    return this.page.locator('app-table-body app-table-body-row .profile-name-link').first();
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Ожидает GET списка корневой папки Cal ID или её подпапки.
   * @param folderId Id подпапки; без него ожидается список корня.
   * @returns Ответ API со списком папки.
   */
  waitForFolderList(folderId?: number): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.publicList &&
          url.searchParams.get('folderId') === (folderId === undefined ? null : String(folderId)) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC и дожидается её списка.
   * @returns Папки корня из ответа API.
   */
  async openCalIdRoot(): Promise<FolderListBody> {
    const listed = this.waitForFolderList();
    await this.openRoute(data.routes.publicRoot);
    const response = await test.step(`Дождаться списка папки [путь=${data.api.publicList}]`, () =>
      listed);
    await this.waitFor(this.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Открывает дропдаун "+ New" и окно "Create folder" (подготовка без проверок).
   */
  async openCreateFolderModal(): Promise<void> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.waitFor(this.folderNameInput);
  }

  /**
   * Нажимает "Create" и дожидается создания папки и обновлённого списка текущей папки.
   * @param folderId Id текущей подпапки; без него — корень Cal ID.
   * @returns Папки текущей папки после создания.
   */
  async submitFolder(folderId?: number): Promise<FolderListBody> {
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder &&
        response.ok(),
    );
    const listed = this.waitForFolderList(folderId);
    await this.click(this.getFooterButton('Create'));
    await created;
    const response = await test.step(`Дождаться списка папки [путь=${data.api.publicList}]`, () =>
      listed);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Открывает подпапку по имени из таблицы текущей папки.
   * @param name Имя подпапки.
   * @param folderId Id подпапки.
   */
  async openSubfolder(name: string, folderId: number): Promise<void> {
    const listed = this.waitForFolderList(folderId);
    await this.click(this.getFolderRow(name).locator('.profile-name-link'));
    await test.step(`Дождаться списка подпапки [id=${folderId}]`, () => listed);
    await this.checkUrl(this.page, new RegExp(`/folder/${folderId}(\\?|$)`));
    await this.waitFor(this.newButton);
  }

  /**
   * Удаляет папку текущей таблицы через 3dot → "Delete" → "Delete" в окне предупреждения.
   * @param name Имя папки.
   */
  async deleteFolder(name: string): Promise<void> {
    const row = this.getFolderRow(name);
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.modal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.getFooterButton(data.deleteOption));
    await deleted;
    await this.waitFor(row, 'detached');
  }

  /**
   * Удаляет из корня Cal ID папки "AA-900464 unique" и "AA-900464 parent" этого варианта (вложенные — вместе с родителем).
   */
  async deleteCaseFolders(): Promise<void> {
    const { folders = [] } = await this.openCalIdRoot();
    for (const name of [data.uniqueFolderName, data.parentFolderName]) {
      const count = folders.filter((folder) => folder.name === name).length;
      for (let index = 0; index < count; index += 1) await this.deleteFolder(name);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, корень Cal ID без папок кейса и подпапка "AA-900464 parent".
   */
  async prepareParentFolder(): Promise<void> {
    await this.logIn();
    await this.deleteCaseFolders();
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.parentFolderName);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    await this.waitFor(this.getFolderRow(data.parentFolderName));
  }

  /**
   * Мягко проверяет пункт 4.2: первая строка таблицы корня — созданная папка; шаги 5–9 выполняются и при расхождении.
   * @param name Имя созданной папки.
   */
  async checkFirstRowSoftly(name: string): Promise<void> {
    await this.recordCheck(
      `Проверить первую строку таблицы [локатор=${this.firstRowName}, ожидается=${name}]`,
      () => expect.soft(this.firstRowName).toHaveAttribute('title', name),
      data.expected.uniqueOnTop,
    );
  }

  /**
   * Сценарий AA-900464-001: папка в корне Cal ID и папка с тем же именем, что у родителя, во вложенной подпапке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderCreation({
    folderPage: page,
    expectedResult,
  }: FolderCreationFixtures): Promise<void> {
    // Шаг 1: "+ New" в корне Cal ID.
    await page.click(page.newButton);
    await page.checkVisibility(page.createFolderOption, data.expected.rootDropdown);

    // Шаг 2: "Create folder".
    await page.click(page.createFolderOption);
    await page.checkVisibility(
      [page.createFolderTitle, page.folderNameInput, page.getFooterButton('Create')],
      data.expected.rootModal,
    );

    // Шаги 3–4: имя "AA-900464 unique" и "Create".
    await page.fill(page.folderNameInput, data.uniqueFolderName);
    const rootFolders = await page.submitFolder();
    await page.checkElementCount(page.modal, 0, data.expected.rootModalClosed);
    await page.checkFirstRowSoftly(data.uniqueFolderName);

    // Шаг 5: открыть подпапку "AA-900464 parent".
    const parent = (rootFolders.folders ?? []).find(
      (folder) => folder.name === data.parentFolderName && folder.parentId === null,
    );
    if (!parent) throw new Error(`В корне Cal ID нет папки ${data.parentFolderName}`);
    await page.openSubfolder(data.parentFolderName, parent.id);

    // Шаг 6: "+ New" в подпапке.
    await page.click(page.newButton);
    await page.checkVisibility(page.createFolderOption, data.expected.subfolderDropdown);

    // Шаг 7: "Create folder".
    await page.click(page.createFolderOption);
    await page.checkVisibility(
      [page.createFolderTitle, page.folderNameInput, page.getFooterButton('Create')],
      data.expected.subfolderModal,
    );

    // Шаги 8–9: имя "AA-900464 parent" и "Create".
    await page.fill(page.folderNameInput, data.parentFolderName);
    const nestedFolders = await page.submitFolder(parent.id);
    await page.checkElementCount(page.modal, 0, data.expected.subfolderModalClosed);
    await page.checkContains(
      (nestedFolders.folders ?? []).map((folder) => `${folder.parentId}:${folder.name}`),
      `${parent.id}:${data.parentFolderName}`,
      'Список подпапки содержит вложенную папку с именем родителя',
    );
    await page.checkVisibility(page.getFolderRow(data.parentFolderName), expectedResult);
  }
}
