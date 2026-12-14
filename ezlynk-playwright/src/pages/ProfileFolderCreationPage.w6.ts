import { expect, test, type Locator, type Response } from '@playwright/test';
import { PROFILE_FOLDER_CREATION as data } from '../testdata/profileFolderCreation.w6.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w6-1.js';

type FolderCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderCreationFixtures.w6.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Папки раздела "ECU Profiles" кейса AA-900464-001 только через UI: "+ New" → "Create folder", поиск своей
 * строки прокруткой таблицы с догрузкой порций, открытие подпапки и удаление своих папок по id через 3dot.
 */
export class ProfileFolderCreationPage extends EcuProfileBinaryDownloadPage {
  /** Id папок корня Cal ID, созданных этим прогоном (вложенная папка удаляется вместе с родителем). */
  private readonly createdFolderIds = new Map<string, number>();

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
      .filter({ hasText: formatExactText(data.createFolderOption) });
  }

  /**
   * Находит открытое модальное окно.
   * @returns Локатор содержимого модального окна.
   */
  get modal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит кнопку закрытия (X) модального окна.
   * @returns Локатор кнопки закрытия.
   */
  get modalCloseButton(): Locator {
    return this.modal.locator('app-modal-close-button');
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
    return this.page
      .locator('.modal-adaptive-content-holder app-modal-footer app-button')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит ссылки имён во всех строках таблицы текущей папки.
   * @returns Локатор имён строк.
   */
  get rowNames(): Locator {
    return this.tableRows.locator('.profile-name-link');
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.tableRows.filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку папки в таблице текущей папки по id.
   * @param id Id папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.folderRowIdPrefix}${id}"]`,
    );
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   * @returns Ожидание успешного ответа.
   */
  startAppResponseWait(method: string, path: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname === path &&
        response.ok(),
      { timeout: data.listTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC и дожидается первой порции её таблицы.
   */
  async openCalIdRoot(): Promise<void> {
    const listed = this.startAppResponseWait('GET', data.api.publicList);
    await this.openRoute(data.routes.publicRoot);
    await test.step(`Дождаться порции таблицы [путь=${data.api.publicList}]`, () => listed);
    await this.waitFor(this.newButton);
    await test.step(`Дождаться строк таблицы [локатор=${this.tableRows}]`, () =>
      this.tableRows.first().waitFor({ timeout: data.listTimeoutMs }));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: папки других тестов в корне Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.tableRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.tableRows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.tableRows)
          .not.toHaveCount(shown, { timeout: data.listTimeoutMs / data.listScrollAttempts })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Дожидается строки папки в таблице текущей папки, догружая порции прокруткой.
   * @param name Имя папки.
   * @returns Строка папки.
   */
  async waitForFolderRow(name: string): Promise<Locator> {
    const row = this.getFolderRow(name);
    await row
      .first()
      .waitFor({ timeout: data.listTimeoutMs / data.listScrollAttempts })
      .catch(() => undefined);
    await this.scrollToListRow(row);
    await this.waitFor(row);
    return row;
  }

  /**
   * Читает id папки из test-id её строки в таблице.
   * @param row Строка папки.
   * @returns Id папки.
   */
  async readFolderId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.replace(data.folderRowIdPrefix, ''));
    if (!testId.startsWith(data.folderRowIdPrefix) || !Number.isInteger(id)) {
      throw new Error(`Строка папки без id: test-id=${testId}`);
    }
    return id;
  }

  /**
   * Запоминает id своей папки корня Cal ID по её строке в таблице для Cleanup.
   * @param name Имя папки, созданной этим прогоном.
   */
  async rememberFolderId(name: string): Promise<void> {
    if (this.createdFolderIds.has(name)) return;
    const row = this.getFolderRow(name);
    await this.scrollToListRow(row);
    if ((await row.count()) === 0) return;
    this.createdFolderIds.set(name, await this.readFolderId(row.first()));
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
   * Нажимает "Create" и дожидается ответа на создание папки (таблицу обновляет само приложение).
   */
  async submitFolder(): Promise<void> {
    const created = this.startAppResponseWait('POST', data.api.createFolder);
    await this.click(this.getFooterButton('Create'));
    await test.step(`Дождаться создания папки [путь=${data.api.createFolder}]`, () => created);
  }

  /**
   * Открывает подпапку нажатием её имени, найдя строку прокруткой таблицы.
   * @param name Имя подпапки.
   */
  async openSubfolder(name: string): Promise<void> {
    const row = await this.waitForFolderRow(name);
    await this.click(row.locator('.profile-name-link'));
    await this.checkUrl(this.page, data.subfolderRoute);
    await this.waitFor(this.newButton);
  }

  /**
   * Удаляет свою папку корня Cal ID по id через 3dot → "Delete" → "Delete" (вложенные — вместе с ней).
   * Если строки папки в таблице корня нет, ничего не делает.
   * @param id Id папки, созданной этим прогоном.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
    await this.openCalIdRoot();
    const row = this.getFolderRowById(id);
    await this.scrollToListRow(row);
    if ((await row.count()) === 0) return;
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.deleteOption));
    await this.checkText(this.modal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems);
    await this.click(this.getFooterButton(data.deleteOption));
    await test.step(`Дождаться удаления папки [id=${id}]`, () => deleted);
    await this.waitFor(row, 'detached');
  }

  /**
   * Выполняет Cleanup: закрывает оставшееся окно и удаляет по id папки "AA-900464 unique" и "AA-900464 parent"
   * этого прогона (вложенная "AA-900464 parent" удаляется вместе с родителем).
   */
  async cleanUpCaseFolders(): Promise<void> {
    if (this.page.isClosed()) return;
    if (await this.modalCloseButton.isVisible()) {
      await this.click(this.modalCloseButton);
      await this.waitFor(this.modal, 'detached');
    }
    if (!this.createdFolderIds.has(data.uniqueFolderName) && this.createdFolderIds.size > 0) {
      // Проверка 4.2 могла упасть раньше, чем id папки "unique" был прочитан: ищем её строку в корне.
      await this.openCalIdRoot();
      await this.rememberFolderId(data.uniqueFolderName);
    }
    for (const id of this.createdFolderIds.values()) await this.deleteOwnFolderById(id);
    this.createdFolderIds.clear();
  }

  /**
   * Выполняет Preconditions: вход техником A и подпапка "AA-900464 parent" этого прогона в корне Cal ID.
   * Имена папок содержат метку прогона, поэтому папок кейса с такими именами на стенде ещё нет.
   */
  async prepareParentFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.parentFolderName);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    await this.waitForFolderRow(data.parentFolderName);
    await this.rememberFolderId(data.parentFolderName);
  }

  /**
   * Проверяет пункт 4.2 по поведению стенда (решение заказчика 07.12.2026): таблица корня сортируется по имени,
   * созданная папка видна и стоит после папки "AA-900464 parent" своего прогона.
   */
  async checkUniqueFolderPlace(): Promise<void> {
    const uniqueRow = this.getFolderRow(data.uniqueFolderName);
    await this.scrollToListRow(uniqueRow);
    await this.checkVisibility(uniqueRow, data.expected.uniqueOnTop);
    await this.rememberFolderId(data.uniqueFolderName);
    const names = await test.step(`Прочитать имена строк таблицы [локатор=${this.rowNames}]`, () =>
      this.rowNames.evaluateAll((links) => links.map((link) => link.getAttribute('title') ?? '')));
    await this.checkMinimum(
      names.indexOf(data.parentFolderName),
      0,
      'Строка папки "AA-900464 parent" в таблице корня',
    );
    await this.checkBelow(
      names.indexOf(data.parentFolderName),
      names.indexOf(data.uniqueFolderName),
      'Позиция папки "AA-900464 parent" выше папки "AA-900464 unique" (сортировка по имени)',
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
    await page.submitFolder();
    await page.checkElementCount(page.modal, 0, data.expected.rootModalClosed);
    await page.checkUniqueFolderPlace();

    // Шаг 5: открыть подпапку "AA-900464 parent".
    await page.openSubfolder(data.parentFolderName);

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
    await page.submitFolder();
    await page.checkElementCount(page.modal, 0, data.expected.subfolderModalClosed);
    await page.checkUrl(page.page, data.subfolderRoute);
    await page.checkElementCount(page.getFolderRow(data.parentFolderName), 1, expectedResult);
    await page.checkVisibility(page.getFolderRow(data.parentFolderName), expectedResult);
  }
}
