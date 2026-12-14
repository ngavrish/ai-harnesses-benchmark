import { expect, test, type Locator, type Response } from '@playwright/test';
import { PROFILE_FOLDER_NAME_VALIDATION as data } from '../testdata/profileFolderNameValidation.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type FolderNameValidationFixtures = Parameters<
  Parameters<typeof import('../testdata/profileFolderNameValidationFixtures.w5.js').test>[2]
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
 * Окно "Create folder" в корне Cal ID только через UI: ошибки пустого и занятого имени папки,
 * поиск своей строки прокруткой таблицы и удаление своей папки по id через 3dot.
 */
export class ProfileFolderNameValidationPage extends EcuProfileBinaryDownloadPage {
  /** Момент последнего нажатия "Create" (performance.now() страницы). */
  private createClickedAt?: number;

  /** Id папки "AA-900466 existing", созданной этим прогоном. */
  private createdFolderId?: number;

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
    return this.page.locator('app-modal-close-button');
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
   * Находит круглую иконку ошибки (!) в поле "Folder name".
   * @returns Локатор иконки ошибки поля.
   */
  get folderNameErrorIcon(): Locator {
    return this.modal.locator('app-field-error-handler app-tip-icon');
  }

  /**
   * Находит тултип ошибки поля "Folder name".
   * @returns Локатор содержимого тултипа.
   */
  get folderNameErrorTip(): Locator {
    return this.modal.locator('app-field-error-handler app-tip-content');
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
   * Находит кнопку "Create" окна "Create folder".
   * @returns Локатор кнопки создания.
   */
  get createButton(): Locator {
    return this.getFooterButton('Create');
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
   * @param options okOnly — ждать только успешный ответ.
   * @returns Ожидание ответа.
   */
  startAppResponseWait(
    method: string,
    path: string,
    options: { okOnly?: boolean } = {},
  ): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname === path &&
        (!options.okOnly || response.ok()),
      { timeout: data.listTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC (имя по убыванию) и дожидается первой порции таблицы.
   */
  async openCalIdRoot(): Promise<void> {
    const listed = this.startAppResponseWait('GET', data.api.publicList, { okOnly: true });
    await this.openRoute(data.routes.publicRoot);
    await test.step(`Дождаться порции таблицы [путь=${data.api.publicList}]`, () => listed);
    await this.waitFor(this.newButton);
    await test.step(`Дождаться строк таблицы [локатор=${this.tableRows}]`, () =>
      this.tableRows.first().waitFor({ timeout: data.listTimeoutMs }));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в корне Cal ID могут вытеснить её из первой порции.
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
   * Открывает дропдаун "+ New" и окно "Create folder" (подготовка без проверок).
   */
  async openCreateFolderModal(): Promise<void> {
    await this.click(this.newButton);
    await this.click(this.createFolderOption);
    await this.waitFor(this.folderNameInput);
  }

  /**
   * Нажимает "Create", выдержав паузу app-button после предыдущего нажатия этой кнопки.
   */
  async clickCreate(): Promise<void> {
    const since = this.createClickedAt;
    if (since !== undefined) {
      await test.step(`Дождаться готовности кнопки Create [мс=${data.buttonClickDelayMs}]`, () =>
        this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
          start: since,
          ms: data.buttonClickDelayMs,
        }));
    }
    await this.click(this.createButton);
    this.createClickedAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает "Create" с занятым именем и дожидается ответа стенда на запрос создания, отправленный приложением.
   */
  async submitDuplicateName(): Promise<void> {
    const answered = this.startAppResponseWait('POST', data.api.createFolder);
    await this.clickCreate();
    await test.step(`Дождаться ответа на создание папки [путь=${data.api.createFolder}]`, () =>
      answered);
  }

  /**
   * Закрывает окно "Create folder" крестиком, если оно открыто (Cleanup, без создания папки).
   */
  async closeModalIfOpen(): Promise<void> {
    if ((await this.modal.count()) === 0) return;
    await this.click(this.modalCloseButton);
    await this.waitFor(this.modal, 'detached');
  }

  /**
   * Удаляет свою папку корня Cal ID по id через 3dot → "Delete" → "Delete".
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
    const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems, { okOnly: true });
    await this.click(this.getFooterButton(data.deleteOption));
    await test.step(`Дождаться удаления папки [id=${id}]`, () => deleted);
    await this.waitFor(row, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A и подпапка "AA-900466 existing" этого прогона в корне Cal ID
   * через "+ New". Имя содержит метку прогона, поэтому такой папки на стенде ещё нет.
   */
  async prepareExistingFolder(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, data.existingFolderName);
    const created = this.startAppResponseWait('POST', data.api.createFolder, { okOnly: true });
    await this.click(this.createButton);
    await test.step(`Дождаться создания папки [путь=${data.api.createFolder}]`, () => created);
    await this.waitFor(this.modal, 'detached');
    const row = await this.waitForFolderRow(data.existingFolderName);
    this.createdFolderId = await this.readFolderId(row.first());
  }

  /**
   * Выполняет Cleanup: закрывает окно без создания папки и удаляет по id папку "AA-900466 existing" этого прогона.
   */
  async cleanUpExistingFolder(): Promise<void> {
    if (this.page.isClosed()) return;
    await this.closeModalIfOpen();
    if (this.createdFolderId === undefined) return;
    await this.deleteOwnFolderById(this.createdFolderId);
    this.createdFolderId = undefined;
  }

  /**
   * Сценарий AA-900466-001: "Create" с пустым и с занятым в корне Cal ID именем папки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkFolderNameValidation({
    folderPage: page,
    expectedResult,
  }: FolderNameValidationFixtures): Promise<void> {
    // Шаг 1: "+ New".
    await page.click(page.newButton);
    await page.checkVisibility(page.createFolderOption, data.expected.dropdown);

    // Шаг 2: "Create folder".
    await page.click(page.createFolderOption);
    await page.checkVisibility(
      [page.createFolderTitle, page.folderNameInput, page.createButton],
      data.expected.modal,
    );

    // Шаг 3: "Create" с пустым "Folder name".
    await page.clickCreate();
    await page.checkVisibility(page.folderNameErrorIcon, data.expected.emptyIcon);

    // Шаг 4: иконка (!).
    await page.click(page.folderNameErrorIcon);
    await page.checkVisibility(page.folderNameErrorTip, data.expected.emptyTip);
    await page.checkText(page.folderNameErrorTip, data.emptyNameTip, data.expected.emptyTip);

    // Шаги 5–6: имя "AA-900466 existing" и "Create".
    await page.fill(page.folderNameInput, data.existingFolderName);
    await page.submitDuplicateName();
    await page.checkVisibility(page.folderNameErrorIcon, data.expected.duplicateIcon);
    await page.checkElementCount(
      page.getFolderRow(data.existingFolderName),
      1,
      data.expected.noDuplicate,
    );

    // Шаг 7: иконка (!).
    await page.click(page.folderNameErrorIcon);
    await page.checkVisibility(page.folderNameErrorTip, data.expected.duplicateTip);
    await page.checkText(page.folderNameErrorTip, data.duplicateNameTip, expectedResult);
  }
}
