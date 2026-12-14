import { test, type Locator, type Page, type Response } from '@playwright/test';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_FOLDERS as data } from '../testdata/ecuProfileToDraftsFolders.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type ToDraftsFoldersFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileToDraftsFoldersFixtures.w7.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка INFO своего нерасшаренного public ECU-профиля, меню 3dot и окно "SELECT A DRAFT FOLDER"
 * со списком Draft-папок Cal ID; подготовка и уборка кейса AA-900471-001.
 * Тест работает только через UI: шаблон и свои папки ищутся прокруткой таблицы, папки вкладки DRAFT
 * читаются с экрана, уборка удаляет по id только профиль и папки, созданные этим прогоном.
 */
export class EcuProfileToDraftsFoldersPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseLoggedIn = false;

  /** Идентификатор профиля кейса (копия шаблона; после публикации id не меняется). */
  private caseProfileId: number | undefined;

  /** Идентификаторы подпапок корня DRAFT, созданных этим прогоном. */
  private createdFolderIds: number[] = [];

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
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
   * Находит пункт открытого дропдауна по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта внутри дропдауна.
   */
  getDropdownItem(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле "ECU Profile name" окна копирования профиля.
   * @returns Локатор поля имени копии.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит окно "SELECT A DRAFT FOLDER".
   * @returns Локатор содержимого окна.
   */
  get draftFolderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title .title', { hasText: data.titles.draftFolderModal }),
    });
  }

  /**
   * Находит заголовок открытого модального окна (для пункта 2.1).
   * @returns Локатор заголовка окна.
   */
  get modalTitle(): Locator {
    return this.page.locator('.modal-adaptive-content-holder app-modal-title .title');
  }

  /**
   * Находит корневую папку Cal ID в дереве окна "SELECT A DRAFT FOLDER".
   * @returns Локатор элемента дерева.
   */
  get rootTreeItem(): Locator {
    return this.draftFolderModal
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит иконку галочки корневой папки Cal ID.
   * @returns Локатор иконки галочки.
   */
  get rootTreeTick(): Locator {
    return this.rootTreeItem.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Находит все иконки галочки в дереве окна "SELECT A DRAFT FOLDER".
   * @returns Локатор иконок галочки.
   */
  get treeTicks(): Locator {
    return this.draftFolderModal.locator('app-tree .item-state img[src*="blue-tick"]');
  }

  /**
   * Находит имена непосредственно вложенных в корень Cal ID папок дерева окна.
   * @returns Локатор имён папок первого уровня.
   */
  get childTreeNames(): Locator {
    return this.draftFolderModal.locator(
      'app-tree .item.root ~ app-tree-item > div > .item .item-name',
    );
  }

  /**
   * Находит кнопку "Cancel" окна "SELECT A DRAFT FOLDER".
   * @returns Локатор кнопки.
   */
  get modalCancelButton(): Locator {
    return this.draftFolderModal
      .locator('app-button')
      .filter({ hasText: formatExactText(data.buttons.cancel) });
  }

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит открытое модальное окно папки ("Create folder", "DELETE 1 ITEM").
   * @returns Локатор содержимого модального окна.
   */
  get folderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.folderModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала модального окна папки по тексту.
   * @param text Текст кнопки ("Create", "Delete").
   * @returns Локатор кнопки.
   */
  getFolderModalButton(text: string): Locator {
    return this.getModalButton('.modal-adaptive-content-holder app-modal-footer', text);
  }

  /**
   * Находит отрисованные строки таблицы папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку профиля "AAT-REAL pub 5" (не одноимённую папку) в таблице корня Cal ID.
   * @returns Локатор строк профиля-шаблона.
   */
  get templateRows(): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_profile_id_"]').filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.templateProfileName),
      }),
    });
  }

  /**
   * Находит строки папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строк таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body-row[test-id^="ecu_folder_id_"]').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит строку папки в таблице текущей папки по id.
   * @param id Идентификатор папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_folder_id_${id}"]`);
  }

  /**
   * Ставит ожидание ответа на запрос заданного метода и пути, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Точный путь запроса.
   * @param timeout Сколько ждать ответа.
   * @param query Условие на параметры запроса, если важно, какой из одинаковых запросов ждать.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    method: string,
    path: string,
    timeout: number = data.apiTimeoutMs,
    query: (params: URLSearchParams) => boolean = () => true,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === method && url.pathname === path && query(url.searchParams)
        );
      },
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Ставит ожидание дерева Draft-папок Cal ID кейса, по которому приложение строит окно
   * "SELECT A DRAFT FOLDER".
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDraftHierarchyWait(): () => Promise<Response> {
    return this.startAppResponseWait(
      'GET',
      data.api.hierarchy,
      data.apiTimeoutMs,
      (params) => params.get('calId') === data.calId && params.get('isDraft') === 'true',
    );
  }

  /**
   * Догружает порции таблицы прокруткой, как пользователь, пока условие не выполнится или
   * строки не перестанут прибавляться.
   * @param page Вкладка браузера с таблицей.
   * @param isDone Условие окончания догрузки.
   */
  async scrollTableUntil(page: Page, isDone: () => Promise<boolean>): Promise<void> {
    const rows = page.locator('app-table-body app-table-body-row');
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if (await isDone()) return;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Догружает порции таблицы папки прокруткой, пока в DOM не появится строка: папки и профили
   * других прогонов могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    await this.scrollTableUntil(this.page, async () => (await row.count()) > 0);
    return (await row.count()) > 0;
  }

  /**
   * Открывает корень Cal ID с сортировкой по имени по убыванию и догружает порции до строки;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка таблицы.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в корне ${data.calId} (${folder}): ${row}`);
  }

  /**
   * Читает id записи из атрибута test-id её строки в таблице.
   * @param row Строка профиля или папки.
   * @param kind Вид записи в test-id: profile или folder.
   * @returns Идентификатор записи.
   */
  async readRowId(row: Locator, kind: 'profile' | 'folder'): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(new RegExp(`^ecu_${kind}_id_(\\d+)$`).exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id (${kind}): test-id=${testId}`);
    return id;
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: ProfileFolder, id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
  }

  /**
   * Выбирает пункт меню 3dot вкладки INFO профиля.
   * @param option Текст пункта меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Читает имена папок первого уровня дерева окна "SELECT A DRAFT FOLDER".
   * @returns Имена папок без пробелов по краям.
   */
  readTreeFolderNames(): Promise<string[]> {
    return test.step(`Прочитать папки дерева окна [локатор=${this.childTreeNames}]`, async () =>
      (await this.childTreeNames.allTextContents()).map((name) => name.trim()));
  }

  /**
   * Читает с экрана имена папок корня Cal ID на вкладке "DRAFT (M)" в отдельной вкладке браузера:
   * папки стоят в таблице перед профилями, поэтому порции догружаются, пока не появится строка профиля.
   * @returns Имена папок корня Cal ID.
   */
  async readDraftTabFolderNames(): Promise<string[]> {
    const tab = await this.page.context().newPage();
    try {
      const url = new URL(data.routes.draftFolder, this.page.url()).href;
      await test.step(`Открыть вкладку DRAFT в новой вкладке браузера [путь=${data.routes.draftFolder}]`, () =>
        tab.goto(url, { timeout: data.appLoadTimeoutMs }));
      const folderNames = tab.locator(
        'app-table-body-row[test-id^="ecu_folder_id_"] .profile-name-container-wrapper._is-folder .profile-name-link',
      );
      const profileRows = tab.locator('app-table-body-row[test-id^="ecu_profile_id_"]');
      await this.scrollTableUntil(tab, async () => (await profileRows.count()) > 0);
      return await test.step(`Прочитать папки вкладки DRAFT [локатор=${folderNames}]`, () =>
        folderNames.evaluateAll((links) =>
          links.map((link) => (link.getAttribute('title') ?? link.textContent ?? '').trim()),
        ));
    } finally {
      await tab.close();
    }
  }

  /**
   * Открывает окно "SELECT A DRAFT FOLDER" через 3dot → "To drafts" и дожидается дерева папок.
   */
  async openDraftFolderModal(): Promise<void> {
    const hierarchy = this.startDraftHierarchyWait();
    await this.selectProfileOption(data.options.toDrafts);
    await this.checkEqual((await hierarchy()).ok(), true, 'дерево Draft-папок получено');
    await this.waitFor(this.rootTreeItem);
    await this.waitFor(this.childTreeNames.first());
  }

  /**
   * Читает папки первого уровня дерева окна и вкладки "DRAFT (M)". Другие прогоны меняют папки корня
   * на общем стенде: если списки разошлись, окно открывается заново и оба списка читаются ещё раз.
   * @returns Имена папок дерева окна и вкладки DRAFT.
   */
  async readTreeAndDraftFolders(): Promise<{ treeNames: string[]; draftNames: string[] }> {
    let treeNames: string[] = [];
    let draftNames: string[] = [];
    for (let attempt = 1; attempt <= data.folderCompareAttempts; attempt += 1) {
      if (attempt > 1) {
        await this.closeDraftFolderModal();
        await this.openDraftFolderModal();
      }
      treeNames = await this.readTreeFolderNames();
      draftNames = await this.readDraftTabFolderNames();
      if ([...treeNames].sort().join('\n') === [...draftNames].sort().join('\n')) break;
    }
    return { treeNames, draftNames };
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Профиль ищется на вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
      const path = `${route}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: data.appLoadTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.appLoadTimeoutMs }).then(() => true),
        page.waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(this.getMenuItem(data.options.delete));
      const deleted = this.startAppResponseWait(
        'DELETE',
        data.api.deleteItems,
        data.deleteTimeoutMs,
      );
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет свою подпапку корня DRAFT по id: 3dot строки → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Если строки папки нет в корне, ничего не делает.
   * @param id Идентификатор папки, созданной тестом.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
    const row = this.getFolderRowById(id);
    await this.openRoute(`${data.routes.draftFolder}${data.routes.folderSort}`);
    if (!(await this.scrollToListRow(row))) return;
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.options.delete));
    await this.checkText(this.folderModal.locator('app-modal-title'), data.titles.deleteModal);
    const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
    await this.click(this.getFolderModalButton(data.buttons.delete));
    await this.checkEqual((await deleted()).ok(), true, 'удаление папки принято стендом');
    await this.checkElementCount(row, 0);
  }

  /**
   * Удаляет профиль, созданный этим прогоном, по id через UI.
   */
  async deleteCaseProfile(): Promise<void> {
    if (!this.caseLoggedIn || this.page.isClosed() || this.caseProfileId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.caseProfileId);
    this.caseProfileId = undefined;
  }

  /**
   * Удаляет подпапки корня DRAFT, созданные этим прогоном, по id через UI.
   */
  async deleteCaseFolders(): Promise<void> {
    if (!this.caseLoggedIn || this.page.isClosed()) return;
    while (this.createdFolderIds.length > 0) {
      const [id] = this.createdFolderIds;
      if (id === undefined) break;
      await this.deleteOwnFolderById(id);
      this.createdFolderIds.shift();
    }
  }

  /**
   * Создаёт черновую копию PUBLIC-шаблона через 3dot → "Copy" без открытия редактора (копия ложится в DRAFT).
   * Шаблон ищется прокруткой корня PUBLIC; id копии — из ответа стенда на запрос приложения.
   */
  async copyTemplateProfile(): Promise<void> {
    await this.openFolderAtRow('public', this.templateRows);
    await this.checkElementCount(this.templateRows, 1);
    const templateId = await this.readRowId(this.templateRows, 'profile');
    await this.openProfileInfo('public', templateId);
    const copyName = this.startAppResponseWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.options.copy);
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startAppResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.caseProfileId = ((await response.json()) as { id: number }).id;
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Публикует черновую копию в корень Cal ID на вкладке PUBLIC: 3dot → "Publish" → корень → "Next" → "Publish".
   */
  async publishCaseProfile(): Promise<void> {
    await this.openProfileInfo('draft', this.caseId);
    await this.selectProfileOption(data.options.publish);
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.titles.publishSelectFolder,
    );
    await this.waitFor(this.publishStep.locator('app-tree .item.root.selected'));
    await this.click(this.getPublishButton(data.buttons.next));
    const published = this.startAppResponseWait('POST', data.api.buildPublish(this.caseId));
    await this.click(this.getPublishButton(data.buttons.publish));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    await this.checkEqual(
      new URL(response.request().url()).searchParams.get('folderId'),
      'null',
      'публикация в корень Cal ID (folderId=null)',
    );
    const infoUrl = new RegExp(`/list/public/${data.calId}/profile/${this.caseId}/info`);
    await test.step(`Дождаться адреса страницы [ожидается=${infoUrl}]`, () =>
      this.page.waitForURL(infoUrl, { timeout: data.apiTimeoutMs }));
  }

  /**
   * Создаёт в корне Cal ID на вкладке DRAFT подпапки кейса через "+ New" → "Create folder" и запоминает
   * их id из строк таблицы.
   */
  async createCaseFolders(): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}${data.routes.folderSort}`);
    await this.waitFor(this.newButton);
    for (const name of data.folderNames) {
      await this.click(this.newButton);
      await this.click(this.getDropdownItem(data.options.createFolder));
      await this.fill(this.folderNameInput, name);
      const created = this.startAppResponseWait('POST', data.api.createFolder);
      await this.click(this.getFolderModalButton(data.buttons.create));
      await this.checkEqual((await created()).ok(), true, 'создание папки принято стендом');
      await this.waitFor(this.folderModal, 'detached');
      const row = this.getFolderRow(name);
      if (!(await this.scrollToListRow(row))) await this.openFolderAtRow('draft', row);
      await this.checkElementCount(row, 1);
      this.createdFolderIds.push(await this.readRowId(row, 'folder'));
    }
  }

  /**
   * Закрывает окно "SELECT A DRAFT FOLDER" кнопкой "Cancel" без подтверждения, если окно открыто.
   */
  async closeDraftFolderModal(): Promise<void> {
    if (this.page.isClosed() || !(await this.draftFolderModal.count())) return;
    await this.click(this.modalCancelButton);
    await this.waitFor(this.draftFolderModal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, свой нерасшаренный public-профиль в корне PUBLIC,
   * две подпапки корня DRAFT, стартовая вкладка INFO профиля.
   */
  async prepareToDraftsFoldersCase(): Promise<void> {
    await this.logIn();
    this.caseLoggedIn = true;
    await this.copyTemplateProfile();
    await this.publishCaseProfile();
    await this.createCaseFolders();
    await this.openProfileInfo('public', this.caseId);
  }

  /**
   * Выполняет Cleanup: закрывает окно без подтверждения, удаляет профиль и подпапки этого прогона.
   */
  async cleanUpToDraftsFoldersCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.closeDraftFolderModal(),
      () => this.deleteCaseProfile(),
      () => this.deleteCaseFolders(),
    ]);
  }

  /**
   * Сценарий AA-900471-001: 3dot → "To drafts" на вкладке INFO своего public-профиля и проверка окна
   * "SELECT A DRAFT FOLDER".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDraftFolderModal({
    toDraftsFoldersPage: page,
    expectedResult,
  }: ToDraftsFoldersFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot.
    await page.click(page.profileMenuButton);
    await page.checkVisibility(page.getDropdownItem(data.options.toDrafts), expected.dropdown);

    // Шаг 2: опция "To drafts"; дерево окна строится из ответа hierarchy по Draft-папкам Cal ID.
    const hierarchy = page.startDraftHierarchyWait();
    await page.click(page.getDropdownItem(data.options.toDrafts));
    await page.checkText(page.modalTitle, data.titles.draftFolderModal, expected.modal);

    // 2.2: корень Cal ID и те же папки первого уровня, что на вкладке "DRAFT (M)" (читается с экрана
    // в отдельной вкладке браузера сразу после отрисовки дерева).
    await page.checkEqual((await hierarchy()).ok(), true, 'дерево Draft-папок получено');
    await page.checkVisibility(page.rootTreeItem, expected.folderList);
    await page.waitFor(page.childTreeNames.first());
    const { treeNames, draftNames } = await page.readTreeAndDraftFolders();
    await page.checkMinimum(
      treeNames.length,
      data.folderNames.length,
      'папок первого уровня в дереве',
      expected.folderList,
    );
    await page.checkDeepEqual(
      [...treeNames].sort(),
      [...draftNames].sort(),
      'папки первого уровня дерева и вкладки DRAFT',
      expected.folderList,
    );
    await page.checkDeepEqual(
      data.folderNames.filter((name) => !treeNames.includes(name)),
      [],
      'подпапки DRAFT из Preconditions, которых нет в дереве',
      expected.folderList,
    );

    // 2.3: корень выбран по умолчанию, рядом с названием галочка; другие папки галочки не имеют.
    await page.checkClass(page.rootTreeItem, /\bselected\b/, expected.rootSelected);
    await page.checkElementCount(page.treeTicks, 1, expected.rootSelected);
    await page.checkVisibility(page.rootTreeTick, expectedResult);
  }
}
