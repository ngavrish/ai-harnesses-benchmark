import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_FOLDERS as data } from '../testdata/ecuProfileToDraftsFolders.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type ToDraftsFoldersFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileToDraftsFoldersFixtures.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

type FolderListBody = {
  folders?: Array<{ id: number; name: string; parentId: number | null }>;
};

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
 */
export class EcuProfileToDraftsFoldersPage extends EcuProfileCreationPage {
  /** Идентификатор профиля кейса (копия шаблона; после публикации id не меняется). */
  private caseProfileId: number | undefined;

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
   * Находит строки папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строк таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Ставит ожидание ответа API портала заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      data.apiTimeoutMs,
    );
  }

  /**
   * Ставит ожидание дерева Draft-папок Cal ID кейса, по которому строится окно "SELECT A DRAFT FOLDER".
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDraftHierarchyWait(): () => Promise<Response> {
    return this.startSlowResponseWait(
      data.api.hierarchy,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.hierarchy &&
          url.searchParams.get('calId') === data.calId &&
          url.searchParams.get('isDraft') === 'true'
        );
      },
      data.apiTimeoutMs,
    );
  }

  /**
   * Ставит ожидание списка корня Cal ID на вкладке DRAFT (запрос без folderId).
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDraftRootListWait(): () => Promise<Response> {
    return this.startSlowResponseWait(
      data.api.draftList,
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.draftList &&
          !url.searchParams.has('folderId')
        );
      },
      data.apiTimeoutMs,
    );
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
   * Читает список профилей корня Cal ID через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня Cal ID.
   */
  async readProfileList(folder: ProfileFolder): Promise<Array<{ id: number; name: string }>> {
    const path = data.api.buildList(folder);
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Читает имена папок корня Cal ID вкладки "DRAFT (M)" свежим запросом списка, которым её заполняет страница.
   * @returns Имена папок корня Cal ID.
   */
  async readDraftRootFolders(): Promise<string[]> {
    const path = data.api.draftList;
    const body = await test.step(`Прочитать папки вкладки DRAFT [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список папок DRAFT: HTTP ${response.status}`);
        return (await response.json()) as FolderListBody;
      }, path));
    return (body.folders ?? []).filter((folder) => folder.parentId === null).map((f) => f.name);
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
   * Удаляет профиль через 3dot → "Delete" на вкладке INFO и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfile(folder: ProfileFolder, id: number): Promise<void> {
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.options.delete);
    await this.checkText(this.deleteModalTitle, data.titles.deleteModal);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
    await this.checkEqual((await deleted()).ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили кейса этого варианта и повтора из корня PUBLIC и DRAFT (остатки прошлых прогонов или этого).
   */
  async deleteCaseProfiles(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    for (const folder of ['public', 'draft'] as const) {
      const profiles = await this.readProfileList(folder);
      // Точное имя с номером повтора: профили других вариантов и повторов не трогаем.
      const leftovers = profiles.filter(
        (profile) => isRunName(profile.name) && profile.name === data.profileName,
      );
      for (const profile of leftovers) await this.deleteProfile(folder, profile.id);
    }
    this.caseProfileId = undefined;
  }

  /**
   * Открывает корень Cal ID на вкладке DRAFT и читает его папки из ответа списка.
   * @returns Папки корня Cal ID.
   */
  async openDraftRoot(): Promise<NonNullable<FolderListBody['folders']>> {
    const listed = this.startDraftRootListWait();
    await this.openRoute(data.routes.draftFolder);
    const response = await listed();
    await this.checkEqual(response.ok(), true, 'список корня Cal ID DRAFT получен');
    await this.waitFor(this.newButton);
    return ((await response.json()) as FolderListBody).folders ?? [];
  }

  /**
   * Удаляет первую папку с указанным именем через 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * @param name Имя папки в текущей таблице.
   */
  async deleteFolderRow(name: string): Promise<void> {
    // Дубли от прерванных прогонов удаляются по одному: берём первую строку и ждём, пока строк станет меньше.
    const rows = this.getFolderRow(name);
    await this.waitFor(rows.first());
    const remaining = (await rows.count()) - 1;
    const row = rows.first();
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.options.delete));
    await this.checkText(this.folderModal.locator('app-modal-title'), data.titles.deleteModal);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getFolderModalButton(data.buttons.delete));
    await this.checkEqual((await deleted()).ok(), true, 'удаление папки принято стендом');
    await this.checkElementCount(rows, Math.max(remaining, 0));
  }

  /**
   * Удаляет из корня DRAFT подпапки кейса этого варианта и повтора.
   */
  async deleteCaseFolders(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const folders = await this.openDraftRoot();
    for (const name of data.folderNames) {
      const count = folders.filter(
        (folder) => isRunName(folder.name) && folder.name === name && folder.parentId === null,
      ).length;
      for (let index = 0; index < count; index += 1) await this.deleteFolderRow(name);
    }
  }

  /**
   * Создаёт черновую копию PUBLIC-шаблона через 3dot → "Copy" без открытия редактора (копия ложится в DRAFT).
   */
  async copyTemplateProfile(): Promise<void> {
    const profiles = await this.readProfileList('public');
    const template = profiles.find((profile) => profile.name === data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC ${data.calId}`);
    await this.openProfileInfo('public', template.id);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.options.copy);
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startApiWait('POST', data.api.copyProfile);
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
    const publishPath = data.api.buildPublish(this.caseId);
    const published = this.startApiWait('POST', publishPath);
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
   * Создаёт в корне Cal ID на вкладке DRAFT подпапки кейса через "+ New" → "Create folder".
   */
  async createCaseFolders(): Promise<void> {
    await this.openDraftRoot();
    for (const name of data.folderNames) {
      await this.click(this.newButton);
      await this.click(this.getDropdownItem(data.options.createFolder));
      await this.fill(this.folderNameInput, name);
      const created = this.startApiWait('POST', data.api.createFolder);
      const listed = this.startDraftRootListWait();
      await this.click(this.getFolderModalButton(data.buttons.create));
      await this.checkEqual((await created()).ok(), true, 'создание папки принято стендом');
      await listed();
      await this.waitFor(this.folderModal, 'detached');
      await this.waitFor(this.getFolderRow(name));
    }
  }

  /**
   * Закрывает окно "SELECT A DRAFT FOLDER" кнопкой "Cancel" без подтверждения, если окно открыто.
   */
  async closeDraftFolderModal(): Promise<void> {
    if (!(await this.draftFolderModal.count())) return;
    await this.click(this.modalCancelButton);
    await this.waitFor(this.draftFolderModal, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, свой нерасшаренный public-профиль в корне
   * PUBLIC, две подпапки корня DRAFT, стартовая вкладка INFO профиля.
   */
  async prepareToDraftsFoldersCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseProfiles();
    await this.deleteCaseFolders();
    await this.copyTemplateProfile();
    await this.publishCaseProfile();
    await this.createCaseFolders();
    await this.openProfileInfo('public', this.caseId);
  }

  /**
   * Выполняет Cleanup: закрывает окно без подтверждения, удаляет профиль и подпапки кейса.
   */
  async cleanUpToDraftsFoldersCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.closeDraftFolderModal(),
      () => this.deleteCaseProfiles(),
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

    // 2.2: корень Cal ID и те же папки первого уровня, что на вкладке "DRAFT (M)". Другие варианты
    // меняют папки корня на общем стенде, поэтому список вкладки читается сразу после отрисовки дерева.
    await page.checkEqual((await hierarchy()).ok(), true, 'дерево Draft-папок получено');
    await page.checkVisibility(page.rootTreeItem, expected.folderList);
    await page.waitFor(page.childTreeNames.first());
    const treeNames = await page.readTreeFolderNames();
    const draftNames = await page.readDraftRootFolders();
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
