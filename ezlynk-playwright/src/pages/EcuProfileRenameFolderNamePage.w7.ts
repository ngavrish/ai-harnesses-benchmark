import { test, type Locator, type Page, type Response } from '@playwright/test';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_RENAME_FOLDER_NAME as data } from '../testdata/ecuProfileRenameFolderName.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type RenameFolderNameFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileRenameFolderNameFixtures.w7.js').test>[2]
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
 * Корень Cal ID F_SUPERDUTY_1112_67LCA на вкладке PUBLIC: переименование ECU-профиля в имя
 * существующей папки той же корневой папки; подготовка и уборка кейса AA-900487-001.
 * Тест работает только через UI: шаблон, свой профиль и своя папка ищутся прокруткой таблицы,
 * id берутся из ответов стенда на действия приложения и из test-id строк, уборка удаляет по id
 * только профиль и папку, созданные этим прогоном.
 */
export class EcuProfileRenameFolderNamePage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseLoggedIn = false;

  /** Идентификатор профиля кейса (копия шаблона; после публикации id не меняется). */
  private caseProfileId: number | undefined;

  /** Идентификатор папки кейса в корне Cal ID на PUBLIC. */
  private caseFolderId: number | undefined;

  /**
   * Возвращает идентификатор профиля кейса, созданного в Preconditions.
   * @returns Идентификатор профиля.
   */
  get ownProfile(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Возвращает идентификатор папки кейса, созданной в Preconditions.
   * @returns Идентификатор папки.
   */
  get ownFolder(): number {
    if (this.caseFolderId === undefined) throw new Error('Папка кейса не создана');
    return this.caseFolderId;
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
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
   * Находит пункт "Rename" открытого меню 3dot.
   * @returns Локатор пункта меню.
   */
  get renameMenuItem(): Locator {
    return this.getMenuItem(data.options.rename);
  }

  /**
   * Находит видимое содержимое окна "RENAME PROFILE": хост окна имеет нулевой размер.
   * @returns Локатор содержимого окна.
   */
  get renameModal(): Locator {
    return this.page.locator(`${data.renameModal} .modal-adaptive-content-holder`);
  }

  /**
   * Находит заголовок "RENAME PROFILE" окна переименования.
   * @returns Локатор заголовка окна.
   */
  get renameModalTitle(): Locator {
    return this.renameModal
      .locator('app-modal-title .title')
      .filter({ hasText: data.titles.renameModal });
  }

  /**
   * Находит поле "Name" окна "RENAME PROFILE".
   * @returns Локатор поля имени.
   */
  get renameNameInput(): Locator {
    return this.renameModal.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит кнопку "Save" окна "RENAME PROFILE".
   * @returns Локатор кнопки.
   */
  get renameSaveButton(): Locator {
    return this.getModalButton(data.renameModal, data.buttons.save);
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
   * Находит кнопку "+ New" страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит открытое модальное окно папки ("Create folder", "DELETE 1 ITEM").
   * @returns Локатор содержимого окна.
   */
  get openModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля имени папки.
   */
  get folderNameInput(): Locator {
    return this.openModal.locator(`input[placeholder="${data.folderNamePlaceholder}"]`);
  }

  /**
   * Находит кнопку подвала открытого модального окна по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getOpenModalButton(text: string): Locator {
    return this.getModalButton('.modal-adaptive-content-holder app-modal-footer', text);
  }

  /**
   * Находит активную вкладку страницы профиля.
   * @returns Локатор ссылки активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит последний элемент хлебных крошек (имя открытого профиля).
   * @returns Локатор последней крошки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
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
   * Находит строку профиля в таблице текущей папки по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит ссылку с именем профиля в его строке таблицы.
   * @param id Идентификатор профиля.
   * @returns Локатор ссылки имени.
   */
  getProfileNameLink(id: number): Locator {
    return this.getProfileRowById(id).locator('.profile-name-link');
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
   * Находит строку папки кейса с её именем: папку с этим id и этим именем.
   * @returns Локатор строки папки кейса.
   */
  get caseFolderRow(): Locator {
    return this.getFolderRowById(this.ownFolder).filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${data.folderName}"]`,
      ),
    });
  }

  /**
   * Ставит ожидание ответа на запрос заданного метода и пути, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Точный путь запроса.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    method: string,
    path: string,
    timeout: number = data.apiTimeoutMs,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Догружает порции таблицы прокруткой, как пользователь, пока строка не появится в DOM или
   * строки не перестанут прибавляться: записи других прогонов могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.page.locator('app-table-body app-table-body-row');
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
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
   * Открывает корень Cal ID с сортировкой по имени по убыванию и догружает порции до строки;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка таблицы.
   * @returns true, если строка появилась.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<boolean> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return true;
      }
    }
    return false;
  }

  /**
   * Открывает корень Cal ID и догружает порции до строки; без строки — ошибка подготовки.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка таблицы.
   */
  async openFolderAtRequiredRow(folder: ProfileFolder, row: Locator): Promise<void> {
    if (!(await this.openFolderAtRow(folder, row)))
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
   * Открывает вкладку INFO своего профиля, если он есть на вкладке; иначе стенд уводит на notFound.
   * @param page Страница сессии владельца.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   * @returns true, если вкладка INFO профиля открылась.
   */
  async openOwnProfileInfoIfPresent(
    page: Page,
    folder: ProfileFolder,
    id: number,
  ): Promise<boolean> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    const path = `${route}/profile/${id}/info`;
    await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
      page.goto(new URL(path, page.url()).href, { timeout: data.appLoadTimeoutMs }));
    return Promise.race([
      page
        .locator('app-ecu-profile-context-menu .dropdown-icon')
        .first()
        .waitFor({ timeout: data.appLoadTimeoutMs })
        .then(() => true),
      page.waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs }).then(() => false),
    ]).catch(() => false);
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
   * Открывает меню 3dot в строке профиля таблицы.
   * @param id Идентификатор профиля.
   */
  async openRowMenu(id: number): Promise<void> {
    const row = this.getProfileRowById(id);
    await this.waitFor(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Нажимает "Save" окна "RENAME PROFILE" и дожидается ответа стенда на запрос приложения.
   * @param id Идентификатор переименовываемого профиля.
   * @returns Ответ стенда на сохранение имени.
   */
  async saveRename(id: number): Promise<Response> {
    const saved = this.startAppResponseWait('PUT', data.api.buildRename(id));
    await this.click(this.renameSaveButton);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'сохранение имени принято стендом');
    return response;
  }

  /**
   * Создаёт черновую копию PUBLIC-шаблона через 3dot → "Copy" без открытия редактора (копия ложится в DRAFT).
   * Шаблон ищется прокруткой корня PUBLIC; id копии — из ответа стенда на запрос приложения.
   */
  async copyTemplateProfile(): Promise<void> {
    await this.openFolderAtRequiredRow('public', this.templateRows);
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
    const id = this.ownProfile;
    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.options.publish);
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.titles.publishSelectFolder,
    );
    await this.waitFor(this.publishStep.locator('app-tree .item.root.selected'));
    await this.click(this.getPublishButton(data.buttons.next));
    const published = this.startAppResponseWait('POST', data.api.buildPublish(id));
    await this.click(this.getPublishButton(data.buttons.publish));
    await this.checkEqual((await published()).ok(), true, 'публикация профиля принята стендом');
    const infoUrl = new RegExp(`/list/public/${data.calId}/profile/${id}/info`);
    await test.step(`Дождаться адреса страницы [ожидается=${infoUrl}]`, () =>
      this.page.waitForURL(infoUrl, { timeout: data.apiTimeoutMs }));
  }

  /**
   * Создаёт папку кейса в корне Cal ID на PUBLIC: "+ New" → "Create folder" → имя → "Create";
   * id папки — из test-id её строки в таблице.
   */
  async createCaseFolder(): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}${data.routes.folderSort}`);
    await this.waitFor(this.newButton);
    await this.click(this.newButton);
    await this.click(this.getDropdownItem(data.options.createFolder));
    await this.fill(this.folderNameInput, data.folderName);
    const created = this.startAppResponseWait('POST', data.api.createFolder);
    await this.click(this.getOpenModalButton(data.buttons.create));
    await this.checkEqual((await created()).ok(), true, 'создание папки принято стендом');
    await this.waitFor(this.openModal, 'detached');
    const row = this.getFolderRow(data.folderName);
    if (!(await this.scrollToListRow(row))) await this.openFolderAtRequiredRow('public', row);
    await this.checkElementCount(row, 1);
    this.caseFolderId = await this.readRowId(row, 'folder');
  }

  /**
   * Выполняет Preconditions: вход техником A, собственные public-профиль и папка в корне Cal ID,
   * открытие корня Cal ID на вкладке PUBLIC со строками профиля и папки.
   */
  async prepareFolderNameCase(): Promise<void> {
    await this.logIn();
    this.caseLoggedIn = true;
    await this.copyTemplateProfile();
    await this.publishCaseProfile();
    await this.createCaseFolder();
    await this.openFolderAtRequiredRow('public', this.getProfileRowById(this.ownProfile));
    await this.waitFor(this.caseFolderRow);
  }

  /**
   * Cleanup кейса: возвращает своему профилю исходное имя на его вкладке INFO
   * (3dot → "Rename" → исходное имя → "Save"), если имя на экране другое.
   */
  async restoreProfileName(): Promise<void> {
    if (!this.caseLoggedIn || this.page.isClosed() || this.caseProfileId === undefined) return;
    const id = this.caseProfileId;
    if (!(await this.openOwnProfileInfoIfPresent(this.page, 'public', id))) return;
    await this.waitFor(this.breadcrumbLast);
    const shownName = (await this.breadcrumbLast.innerText()).trim();
    if (shownName === data.profileName) return;
    await this.selectProfileOption(data.options.rename);
    await this.fill(this.renameNameInput, data.profileName);
    await this.saveRename(id);
    await this.waitFor(this.renameModal, 'detached');
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Профиль ищется на вкладках PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      if (!(await this.openOwnProfileInfoIfPresent(page, folder, id))) continue;
      await this.click(page.locator('app-ecu-profile-context-menu .dropdown-icon').first());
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
   * Удаляет свою папку корня PUBLIC по id: 3dot строки → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * Если строки папки нет в корне, ничего не делает.
   * @param id Идентификатор папки, созданной тестом.
   */
  async deleteOwnFolderById(id: number): Promise<void> {
    const row = this.getFolderRowById(id);
    if (!(await this.openFolderAtRow('public', row))) return;
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.options.delete));
    await this.checkText(this.openModal.locator('app-modal-title'), data.titles.deleteModal);
    const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems, data.deleteTimeoutMs);
    await this.click(this.getOpenModalButton(data.buttons.delete));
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
   * Удаляет папку, созданную этим прогоном, по id через UI.
   */
  async deleteCaseFolder(): Promise<void> {
    if (!this.caseLoggedIn || this.page.isClosed() || this.caseFolderId === undefined) return;
    await this.deleteOwnFolderById(this.caseFolderId);
    this.caseFolderId = undefined;
  }

  /**
   * Выполняет Cleanup кейса: возвращает профилю исходное имя, затем удаляет по id собственные
   * профиль и папку кейса — только сущности этого прогона.
   */
  async restoreAndDeleteOwnData(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.restoreProfileName(),
      () => this.deleteCaseProfile(),
      () => this.deleteCaseFolder(),
    ]);
  }

  /**
   * Сценарий AA-900487-001: профиль корня Cal ID переименовывается через 3dot → "Rename" в имя
   * существующей папки той же корневой папки; новое имя видно в таблице и на вкладке "INFO".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkRenameToFolderName({
    renameFolderNamePage: page,
    expectedResult,
  }: RenameFolderNameFixtures): Promise<void> {
    const { expected, folderName } = data;
    const id = page.ownProfile;
    const folderRow = page.caseFolderRow;

    // Шаг 1: 3dot в строке профиля; 1.1: дропдаун с опцией "Rename".
    await page.openRowMenu(id);
    await page.checkVisibility(page.renameMenuItem, expected.menu);

    // Шаг 2: "Rename"; 2.1: модальное окно "RENAME PROFILE".
    await page.click(page.renameMenuItem);
    await page.checkVisibility(page.renameModalTitle, expected.modal);

    // Шаг 3: имя существующей папки; 3.1: поле "Name" содержит имя папки, которая есть в таблице.
    await page.fill(page.renameNameInput, folderName);
    await page.checkValue(page.renameNameInput, folderName, expected.nameEntered);
    await page.checkElementCount(folderRow, 1, expected.nameEntered);

    // Шаг 4: "Save"; 4.1: окно закрыто, в таблице профиль с именем папки (папка остаётся).
    await page.saveRename(id);
    await page.checkElementCount(page.renameModal, 0, expected.renamedInTable);
    await page.checkText(
      page.getProfileNameLink(id),
      formatExactText(folderName),
      expected.renamedInTable,
    );
    await page.checkElementCount(folderRow, 1, expected.renamedInTable);

    // Шаг 5: имя профиля в таблице; 5.1: вкладка "INFO" профиля с тем же именем.
    await page.click(page.getProfileNameLink(id));
    await page.checkUrl(
      page.page,
      new RegExp(`/wp/ecuProfile/list/public/${data.calId}/profile/${id}/info(\\?.*)?$`),
      {},
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, data.infoTab, expected.infoOpened);
    await page.checkText(page.breadcrumbLast, formatExactText(folderName), expectedResult);
  }
}
