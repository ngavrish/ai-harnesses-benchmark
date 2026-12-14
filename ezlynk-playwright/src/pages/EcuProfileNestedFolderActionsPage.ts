import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NESTED_FOLDER_ACTIONS as data } from '../testdata/ecuProfileNestedFolderActions.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileOwnerFilterPage } from './EcuProfileOwnerFilterPage.js';

type NestedFolderFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNestedFolderActionsFixtures.js').test>[2]
>[0];

/** Вкладка раздела ECU Profiles. */
type NestedTab = 'public' | 'draft';

/** Общий профиль стенда, который читает кейс. */
type ProfileKey = keyof typeof data.profiles;

/** Собственная копия кейса. */
type CopyKey = keyof typeof data.copyNames;

/** Папка кейса. */
type CaseFolderKey = keyof typeof data.folderNames;

/** Столбец с кликабельным заголовком сортировки. */
type HeaderSort = keyof typeof data.sortHeaders;

/** Направление сортировки. */
type SortDirection = 'asc' | 'desc';

/** Профиль из ответа API списка папки. */
type ListedProfile = {
  id: number;
  name: string;
  usesLeft?: number | null;
  isGeneric?: boolean;
  rate?: { name?: string; sortOrder?: number } | null;
  creationTime?: string;
  originalEcuProfileCompany?: { name?: string } | null;
};

/** Содержимое папки из ответа API списка. */
type NestedListBody = {
  countTotal?: number;
  folders?: Array<{ id: number; name: string }>;
  profiles?: ListedProfile[];
};

/** Папка дерева PUBLIC: родитель null — корень папки Cal ID. */
type WalkedFolder = { id: number; name: string; parentId: number | null };

/** Профиль дерева PUBLIC с папкой, в которой он лежит (null — корень папки Cal ID). */
type WalkedProfile = ListedProfile & { folderId: number | null };

/** Профиль, рейт-тег которого меняется через плашку столбца "Rate" его строки. */
type RateTarget = { id: number; name: string; shared: boolean };

/** Записанное до кейса состояние общего профиля: папка (и путь имён от корня), рейт-тег. */
type RecordedProfile = RateTarget & { folderId: number | null; path: string[]; rate: string };

/** Строка таблицы папки: отображаемое имя, ключ "Owner" стенда, ранг "Rate" и дата из ответа API. */
type TableRow = {
  kind: 'folder' | 'profile';
  id: number;
  name: string;
  owner: string;
  rate: number;
  created: number;
};

/** Таблица папки после загрузки списка: сортировка запроса и строки в порядке отображения. */
type SortedTable = { tab: NestedTab; sortBy: string; dir: string; rows: TableRow[] };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Раздел "ECU Profiles": вложенная папка кейса на вкладках PUBLIC и DRAFT папки Cal ID
 * F_SUPERDUTY_1112_67LCA — меню 3dot строк, "Auto Share", рейт-тег, сортировка, фильтр "Owner" и "+ New".
 */
export class EcuProfileNestedFolderActionsPage extends EcuProfileOwnerFilterPage {
  /** Вход выполнен: Cleanup работает только в авторизованной сессии. */
  private loggedIn = false;

  /** Записанное до кейса состояние общих профилей. */
  private recordedProfiles: Partial<Record<ProfileKey, RecordedProfile>> = {};

  /** Id папок, созданных Preconditions. */
  private caseFolderIds: Partial<Record<CaseFolderKey, number>> = {};

  /** Id копий, созданных Preconditions. */
  private copyIds: Partial<Record<CopyKey, number>> = {};

  /** "AAT-REAL B rated" перемещён в папку кейса и должен вернуться в Cleanup. */
  private sharedMoved = false;

  /** Сортировка последнего загруженного списка папки (общая для вкладок, хранится в localStorage). */
  private currentSort: { sortBy: string; dir: string } = { ...data.defaultSort };

  /**
   * Сообщает, можно ли выполнять Cleanup: вход выполнен и страница не закрыта.
   * @returns Признак готовой страницы.
   */
  get isPageReady(): boolean {
    return this.loggedIn && !this.page.isClosed();
  }

  /**
   * Возвращает записанное состояние общего профиля.
   * @param key Профиль кейса.
   * @returns Записанное состояние.
   */
  getRecordedProfile(key: ProfileKey): RecordedProfile {
    const profile = this.recordedProfiles[key];
    if (!profile) throw new Error(`Состояние профиля ${data.profiles[key]} не записано`);
    return profile;
  }

  /**
   * Возвращает id папки, созданной Preconditions.
   * @param key Папка кейса.
   * @returns Id папки.
   */
  getCaseFolderId(key: CaseFolderKey): number {
    const id = this.caseFolderIds[key];
    if (id === undefined) throw new Error(`Папка кейса ${key} не создана`);
    return id;
  }

  /**
   * Возвращает копию кейса как цель смены рейт-тега.
   * @param key Копия кейса.
   * @returns Id, имя и признак расшаренности копии.
   */
  getCopy(key: CopyKey): RateTarget {
    const id = this.copyIds[key];
    if (id === undefined) throw new Error(`Копия ${data.copyNames[key]} не создана`);
    return { id, name: data.copyNames[key], shared: false };
  }

  /**
   * Находит строку ECU-профиля таблицы текущей папки по id.
   * @param id Id профиля.
   * @returns Локатор строки.
   */
  getCaseProfileRow(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.rowTestIdPrefix.profile}${id}"]`,
    );
  }

  /**
   * Находит строку вложенной папки таблицы текущей папки по id.
   * @param id Id папки.
   * @returns Локатор строки.
   */
  getCaseFolderRow(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.rowTestIdPrefix.folder}${id}"]`,
    );
  }

  /**
   * Находит кнопку 3dot строки ECU-профиля.
   * @param id Id профиля.
   * @returns Локатор кнопки меню профиля.
   */
  getProfileMenuButton(id: number): Locator {
    return this.getCaseProfileRow(id).locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит кнопку 3dot строки вложенной папки.
   * @param id Id папки.
   * @returns Локатор кнопки меню папки.
   */
  getFolderMenuButton(id: number): Locator {
    return this.getCaseFolderRow(id).locator('app-ecu-profile-folder-context-menu .dropdown-icon');
  }

  /**
   * Находит кнопку 3dot панели действий вкладки INFO профиля.
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит плашку текущего рейт-тега в столбце "Rate" строки профиля (без пунктов дропдауна).
   * @param id Id профиля.
   * @returns Локатор названия рейт-тега.
   */
  getRowRateBadge(id: number): Locator {
    return this.getCaseProfileRow(id).locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит открытый дропдаун рейт-тегов.
   * @returns Локатор контейнера дропдауна.
   */
  get openedRatePicker(): Locator {
    return this.page.locator('.rates-container_opened');
  }

  /**
   * Находит тоггл рейт-тега открытого дропдауна.
   * @param tag Название рейт-тега.
   * @returns Локатор тоггла.
   */
  getRatePickerToggle(tag: string): Locator {
    return this.openedRatePicker
      .locator('.rate-item')
      .filter({ has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }) })
      .locator('app-radio');
  }

  /**
   * Находит кнопку "Confirm" окна "CONFIRM CHANGING RATE".
   * @returns Локатор кнопки.
   */
  get rateConfirmButton(): Locator {
    return this.page
      .locator('app-rate-change-confirm .modal-adaptive-content-holder app-button')
      .filter({ hasText: formatExactText(data.menu.confirm) });
  }

  /**
   * Находит переключатель "Auto Share" строки профиля.
   * @param id Id профиля.
   * @returns Локатор подписи переключателя.
   */
  getProfileAutoShareSwitch(id: number): Locator {
    return this.getCaseProfileRow(id).locator('app-autoshare-switch app-text-switch label');
  }

  /**
   * Находит кнопку статуса "Auto Share" строки вложенной папки.
   * @param id Id папки.
   * @returns Локатор подписи переключателя папки.
   */
  getFolderAutoShareSwitch(id: number): Locator {
    return this.getCaseFolderRow(id).locator('app-autoshare-folder-switch app-text-switch label');
  }

  /**
   * Находит контролы "Auto Share" (профилей и папок) в строках таблицы — public-only контролы.
   * @returns Локатор переключателей.
   */
  get autoShareControls(): Locator {
    return this.contentRows.locator('app-autoshare-switch, app-autoshare-folder-switch');
  }

  /**
   * Находит заголовок открытого модального окна.
   * @returns Локатор текста заголовка.
   */
  get openedModalTitle(): Locator {
    return this.page.locator('.modal-adaptive-content-holder app-modal-title .title');
  }

  /**
   * Находит кнопку закрытия (X) открытого модального окна.
   * @returns Локатор кнопки закрытия.
   */
  get openedModalClose(): Locator {
    return this.page.locator('.modal-adaptive-content-holder app-modal-close-button');
  }

  /**
   * Находит модальное окно "MOVE 1 ITEM TO".
   * @returns Локатор окна.
   */
  get moveDialog(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title', { hasText: data.moveModalTitle }),
    });
  }

  /**
   * Находит корневую папку Cal ID в дереве окна перемещения.
   * @returns Локатор корня дерева.
   */
  get moveTreeRoot(): Locator {
    return this.moveDialog.locator('app-tree-item .item.root');
  }

  /**
   * Находит папку дерева окна перемещения по точному имени.
   * @param name Имя папки.
   * @returns Локатор элемента дерева.
   */
  getMoveTreeItem(name: string): Locator {
    return this.moveDialog
      .locator('app-tree-item .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит доступную кнопку "Move" окна перемещения.
   * @returns Локатор кнопки.
   */
  get moveDialogSubmit(): Locator {
    return this.moveDialog
      .locator('app-modal-footer app-button:not(.disabled)')
      .filter({ hasText: formatExactText(data.menu.move) });
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит папку дерева визарда "Publish" по точному имени.
   * @param name Имя папки.
   * @returns Локатор элемента дерева.
   */
  getPublishTreeItem(name: string): Locator {
    return this.publishStep
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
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
   * Находит опцию открытого дропдауна "+ New".
   * @param text Текст опции.
   * @returns Локатор опции.
   */
  getNewOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит открытые дропдауны: опции "+ New", меню 3dot и рейт-теги.
   * @returns Локатор видимых пунктов и открытого дропдауна рейт-тегов.
   */
  get openedDropdowns(): Locator {
    return this.page.locator(
      '.dropdown-container app-context-menu-item:visible, .rates-container_opened',
    );
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдауны.
   * @returns Локатор заголовка портала.
   */
  get portalHeaderTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит кликабельную ячейку заголовка столбца сортировки.
   * @param sortBy Столбец: Name, Owner или Rate.
   * @returns Локатор ячейки заголовка.
   */
  getSortHeader(sortBy: HeaderSort): Locator {
    return this.page
      .locator('app-table-header-row app-table-header-cell .cell.cursor-pointer')
      .filter({
        has: this.page.locator('.cell-name', {
          hasText: formatExactText(data.sortHeaders[sortBy]),
        }),
      });
  }

  /**
   * Находит значок меню сортировки рядом с названием столбца.
   * @returns Локатор значка меню.
   */
  get sortMenuIcon(): Locator {
    return this.page.locator(
      'app-table-header-row app-ecu-profile-extra-context-menu .dropdown-icon',
    );
  }

  /**
   * Формирует путь страницы папки на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param folderId Id вложенной папки; null — корень папки Cal ID.
   * @returns Путь страницы.
   */
  static formatFolderRoute(tab: NestedTab, folderId: number | null): string {
    const root = `${data.routePrefix}${tab}/${data.calId}`;
    return folderId === null ? root : `${root}/folder/${folderId}`;
  }

  /**
   * Формирует путь вкладки INFO профиля.
   * @param tab Вкладка профиля.
   * @param id Id профиля.
   * @returns Путь страницы.
   */
  static formatInfoRoute(tab: NestedTab, id: number): string {
    return `${data.routePrefix}${tab}/${data.calId}/profile/${id}/info`;
  }

  /**
   * Формирует путь API списка папки Cal ID на вкладке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Путь API без параметров.
   */
  static formatListApi(tab: NestedTab): string {
    return `${data.apiPrefix}${tab}/${data.calId}`;
  }

  /**
   * Формирует имена папок от корня папки Cal ID до заданной папки.
   * @param folders Папки дерева по id.
   * @param folderId Папка; null — корень папки Cal ID.
   * @returns Имена папок пути (пустой массив — корень).
   */
  static formatFolderPath(folders: Map<number, WalkedFolder>, folderId: number | null): string[] {
    const names: string[] = [];
    const seen = new Set<number>();
    let current = folderId;
    while (current !== null) {
      const folder = folders.get(current);
      if (!folder || seen.has(current)) throw new Error(`Путь папки ${folderId} не восстановлен`);
      seen.add(current);
      names.unshift(folder.name);
      current = folder.parentId;
    }
    return names;
  }

  /**
   * Запускает ожидание HTTP-ответа до действия, которое отправляет запрос.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout: data.slowResponseTimeoutMs });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /**
   * Читает весь список папки без фильтра "Owner" через API; список должен уместиться в одну порцию.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param folderId Id вложенной папки; null — корень папки Cal ID.
   * @returns Папки и профили папки.
   */
  async fetchFolderList(tab: NestedTab, folderId: number | null): Promise<NestedListBody> {
    const base = `${EcuProfileNestedFolderActionsPage.formatListApi(tab)}?${data.listQuery}`;
    const path = folderId === null ? base : `${base}&folderId=${folderId}`;
    return test.step(`Прочитать список папки через API [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.listTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Список ${path} вернул ${response.status()}`);
      const body = (await response.json()) as NestedListBody;
      const loaded = (body.folders ?? []).length + (body.profiles ?? []).length;
      if (body.countTotal !== undefined && body.countTotal > loaded)
        throw new Error(`Список ${path}: загружено ${loaded} из ${body.countTotal}`);
      return body;
    });
  }

  /**
   * Находит профиль в списке папки через API.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param folderId Папка профиля; null — корень папки Cal ID.
   * @param id Id профиля.
   * @returns Профиль из ответа API.
   */
  async findListedProfile(
    tab: NestedTab,
    folderId: number | null,
    id: number,
  ): Promise<ListedProfile> {
    const body = await this.fetchFolderList(tab, folderId);
    const profile = (body.profiles ?? []).find((item) => item.id === id);
    if (!profile) throw new Error(`Профиля ${id} нет в папке ${folderId} вкладки ${tab}`);
    return profile;
  }

  /**
   * Обходит дерево папок вкладки PUBLIC папки Cal ID через API списка, уровень за уровнем.
   * @returns Папки по id и профили с папкой, в которой они лежат.
   */
  async walkPublicTree(): Promise<{
    folders: Map<number, WalkedFolder>;
    profiles: WalkedProfile[];
  }> {
    const folders = new Map<number, WalkedFolder>();
    const profiles: WalkedProfile[] = [];
    let level: Array<number | null> = [null];
    while (level.length) {
      const bodies = await Promise.all(level.map((id) => this.fetchFolderList('public', id)));
      const next: number[] = [];
      for (const [index, body] of bodies.entries()) {
        const parentId = level[index] ?? null;
        for (const folder of body.folders ?? []) {
          if (folders.has(folder.id)) continue;
          folders.set(folder.id, { id: folder.id, name: folder.name, parentId });
          next.push(folder.id);
        }
        for (const profile of body.profiles ?? [])
          profiles.push({ ...profile, folderId: parentId });
      }
      level = next;
    }
    return { folders, profiles };
  }

  /**
   * Записывает папки и рейт-теги общих профилей кейса по дереву PUBLIC. Если "AAT-REAL B rated"
   * остался в папке кейса прерванного прогона, его исходная папка — корень Cal ID (данные стенда).
   */
  async recordCaseProfiles(): Promise<void> {
    const { folders, profiles } = await this.walkPublicTree();
    for (const key of Object.keys(data.profiles) as ProfileKey[]) {
      const name = data.profiles[key];
      const matches = profiles.filter((profile) => profile.name === name);
      const [profile] = matches;
      if (matches.length !== 1 || !profile)
        throw new Error(
          `Профилей ${name} в дереве PUBLIC ${data.calId}: ${matches.length}, ожидался 1`,
        );
      const path = EcuProfileNestedFolderActionsPage.formatFolderPath(folders, profile.folderId);
      const leftover = path.some((folder) => folder.startsWith(data.casePrefix));
      const rate = profile.rate?.name;
      if (!rate) throw new Error(`У профиля ${name} нет рейт-тега в ответе списка`);
      this.recordedProfiles[key] = {
        id: profile.id,
        name,
        shared: profile.usesLeft != null,
        folderId: leftover ? null : profile.folderId,
        path: leftover ? [] : path,
        rate,
      };
    }
    const shared = this.getRecordedProfile('bRated');
    if (!shared.shared) throw new Error(`Профиль ${shared.name} не расшарен технику A`);
    if (shared.rate !== data.rates.bRated)
      throw new Error(`Рейт-тег ${shared.name}: ${shared.rate}, ожидался ${data.rates.bRated}`);
  }

  /**
   * Подключает ожидание первой порции списка конкретной папки до действия, которое его запрашивает.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param folderId Id вложенной папки; null — корень папки Cal ID.
   * @param sortBy Ожидаемое значение sortBy; без него подходит любое.
   * @returns Ответ API со списком папки.
   */
  trackFolderPageList(tab: NestedTab, folderId: number | null, sortBy?: string): Promise<Response> {
    const path = EcuProfileNestedFolderActionsPage.formatListApi(tab);
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        const skip = url.searchParams.get('skip');
        const folder = url.searchParams.get('folderId');
        const sameFolder =
          folderId === null
            ? folder === null || folder === '' || folder === 'null' || folder === '0'
            : folder === String(folderId);
        return (
          response.request().method() === 'GET' &&
          url.pathname === path &&
          (skip === null || skip === '0') &&
          sameFolder &&
          (sortBy === undefined || url.searchParams.get('sortBy')?.toLowerCase() === sortBy) &&
          response.ok()
        );
      },
      { timeout: data.listTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Открывает страницу папки и дожидается её списка, строк таблицы и кнопки "+ New".
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param folderId Id вложенной папки; null — корень папки Cal ID.
   * @returns Таблица папки с сохранённой сортировкой.
   */
  async openFolderPage(tab: NestedTab, folderId: number | null): Promise<SortedTable> {
    const listed = this.trackFolderPageList(tab, folderId);
    await this.openRoute(EcuProfileNestedFolderActionsPage.formatFolderRoute(tab, folderId));
    const table = await this.readSortedTable(tab, listed);
    await this.waitFor(this.newItemButton);
    return table;
  }

  /**
   * Прокручивает таблицу папки, пока бесконечная прокрутка не подгрузит строку.
   * @param row Строка таблицы.
   */
  async scrollToRow(row: Locator): Promise<void> {
    if (await row.count()) return;
    await test.step(`Прокрутить таблицу до строки [локатор=${row}]`, async () => {
      await expect(async () => {
        if (await row.count()) return;
        const last = this.contentRows.last();
        await last.scrollIntoViewIfNeeded();
        const box = await last.boundingBox();
        if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.scrollStepPx);
        await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
      }).toPass({ timeout: data.listTimeoutMs });
    });
  }

  /**
   * Создаёт папку в открытой папке через "+ New" → "Create folder" → "Create".
   * @param tab Вкладка открытой папки.
   * @param parentId Id открытой папки; null — корень папки Cal ID.
   * @param name Имя новой папки.
   * @returns Id созданной папки.
   */
  async createCaseFolder(tab: NestedTab, parentId: number | null, name: string): Promise<number> {
    await this.click(this.newItemButton);
    await this.click(this.createFolderOption);
    await this.fill(this.folderNameField, name);
    const created = this.startSlowResponseWait(
      data.api.createFolder,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createFolder,
    );
    await this.click(this.getFolderModalButton(data.menu.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, `создание папки ${name} принято стендом`);
    await this.waitFor(this.folderModal, 'detached');
    const body = await this.fetchFolderList(tab, parentId);
    const matches = (body.folders ?? []).filter((folder) => folder.name === name);
    const [folder] = matches;
    if (matches.length !== 1 || !folder)
      throw new Error(
        `Папок ${name} в папке ${parentId} вкладки ${tab}: ${matches.length}, ожидалась 1`,
      );
    return folder.id;
  }

  /**
   * Открывает вкладку INFO профиля и выбирает пункт меню 3dot панели действий.
   * @param tab Вкладка профиля.
   * @param id Id профиля.
   * @param option Пункт меню.
   */
  async selectInfoMenuOption(tab: NestedTab, id: number, option: string): Promise<void> {
    await this.openRoute(EcuProfileNestedFolderActionsPage.formatInfoRoute(tab, id));
    await test.step(`Дождаться меню вкладки INFO [профиль=${id}]`, () =>
      this.infoMenuButton.waitFor({ timeout: data.listTimeoutMs }));
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Копирует общий профиль через INFO → 3dot → "Copy" без открытия редактора; копия попадает в DRAFT.
   * @param source Записанный профиль-источник.
   * @param name Имя копии с меткой прогона.
   * @returns Id копии из ответа POST /api/ECUProfile/Drafts.
   */
  async createProfileCopy(source: RecordedProfile, name: string): Promise<number> {
    const copyNamed = this.startSlowResponseWait(
      data.api.copyName,
      (response) => new URL(response.url()).pathname === data.api.copyName,
    );
    await this.selectInfoMenuOption('public', source.id, data.menu.copy);
    // Стенд подставляет имя копии по ответу CopyName; ввод до ответа перезаписывается.
    await copyNamed();
    await this.fill(this.copyNameInput, name);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startSlowResponseWait(
      data.api.copy,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copy,
    );
    await this.click(this.getModalButton('app-modal-footer', data.menu.create));
    const response = await created();
    await this.checkEqual(
      response.ok(),
      true,
      `копирование профиля ${source.name} принято стендом`,
    );
    const body = (await response.json()) as { id?: unknown };
    if (typeof body.id !== 'number') throw new Error(`Ответ ${data.api.copy} без id копии ${name}`);
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', data.menu.ok));
    await this.waitFor(this.infoModalContent, 'detached');
    return body.id;
  }

  /**
   * Публикует черновую копию в папку кейса PUBLIC: INFO → 3dot → "Publish" → папка → "Next" → "Publish".
   * @param id Id черновой копии.
   */
  async publishToCaseFolder(id: number): Promise<void> {
    const folderId = this.getCaseFolderId('publicFolder');
    await this.selectInfoMenuOption('draft', id, data.menu.publish);
    const target = this.getPublishTreeItem(data.folderNames.publicFolder);
    await this.click(target.locator('.item-name').first());
    await this.waitFor(target.locator('.item-state img[src*="blue-tick"]'));
    await this.click(this.getPublishButton(data.menu.next));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.confirmPublishingTitle,
    );
    const path = `${data.api.profile}${id}${data.api.publish}`;
    const published = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === path,
    );
    await this.click(this.getPublishButton(data.menu.publish));
    const response = await published();
    await this.checkEqual(response.ok(), true, `публикация копии ${id} принята стендом`);
    await this.checkEqual(
      new URL(response.url()).searchParams.get('folderId'),
      String(folderId),
      'папка публикации',
    );
    await this.waitFor(this.publishStep, 'detached');
  }

  /**
   * Перемещает профиль через INFO → 3dot → "Move" в папку окна "MOVE 1 ITEM TO".
   * @param tab Вкладка профиля.
   * @param id Id профиля.
   * @param targetPath Имена папок от корня до папки назначения; пустой массив — корень папки Cal ID.
   */
  async submitProfileMove(tab: NestedTab, id: number, targetPath: string[]): Promise<void> {
    await this.selectInfoMenuOption(tab, id, data.menu.move);
    await this.waitFor(this.moveDialog);
    // Свёрнутые предки папки назначения раскрываются по очереди: дети подгружаются после раскрытия.
    for (const name of targetPath.slice(0, -1)) {
      const node = this.getMoveTreeItem(name);
      await this.checkElementCount(node, 1);
      const collapsed = node.locator('.item-state .icon-dropdown-icon-collapsed');
      if (await collapsed.count()) await this.click(collapsed);
    }
    const last = targetPath.at(-1);
    const target = last === undefined ? this.moveTreeRoot : this.getMoveTreeItem(last);
    await this.checkElementCount(target, 1);
    await this.click(target.locator('.item-name').first());
    await this.checkClass(target, /\bselected\b/);
    const path = `${data.api.profile}${id}${data.api.moveToFolder}`.toLowerCase();
    const moved = this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase().startsWith(path),
    );
    await this.click(this.moveDialogSubmit);
    const response = await moved();
    await this.checkEqual(response.ok(), true, `перемещение профиля ${id} принято стендом`);
    await this.waitFor(this.moveDialog, 'detached');
  }

  /**
   * Удаляет профиль через INFO → 3dot → "Delete" → "Delete".
   * @param tab Вкладка профиля.
   * @param id Id профиля.
   */
  async deleteProfileById(tab: NestedTab, id: number): Promise<void> {
    await this.selectInfoMenuOption(tab, id, data.menu.delete);
    await this.checkText(
      this.page.locator('app-delete-ecu-item-modal app-modal-title .title'),
      data.deleteModalTitle,
    );
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
  }

  /**
   * Назначает профилю рейт-тег через плашку столбца "Rate" → тоггл; если появилось окно
   * "CONFIRM CHANGING RATE", подтверждает "Confirm". Рейт-тег расшаренного технику профиля
   * изменить нельзя: тогда допускается только совпадение.
   * @param profile Профиль открытой папки.
   * @param tag Название рейт-тега.
   */
  async applyRowRate(profile: RateTarget, tag: string): Promise<void> {
    const badge = this.getRowRateBadge(profile.id);
    await this.scrollToRow(this.getCaseProfileRow(profile.id));
    await this.waitFor(badge);
    const current = await test.step(`Прочитать рейт-тег [профиль=${profile.name}]`, async () =>
      ((await badge.textContent()) ?? '').trim());
    if (current === tag) return;
    if (profile.shared)
      throw new Error(
        `Рейт-тег ${current} профиля ${profile.name} не меняется: профиль чужой, ожидался ${tag}`,
      );
    await this.click(badge);
    await this.waitFor(this.openedRatePicker);
    const path = `${data.api.profile}${profile.id}${data.api.rateTag}`;
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && new URL(response.url()).pathname === path,
      { timeout: data.slowResponseTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.getRatePickerToggle(tag));
    const confirmShown = this.rateConfirmButton
      .waitFor({ timeout: data.slowResponseTimeoutMs })
      .then(
        () => true,
        () => false,
      );
    // PUT уходит сразу или только после "Confirm" окна подтверждения.
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${tag}]`, () =>
        Promise.race([saved.then(() => false), confirmShown]));
    if (needsConfirm) await this.click(this.rateConfirmButton);
    const response = await test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => saved);
    await this.checkEqual(response.ok(), true, `смена рейт-тега на ${tag} принята стендом`);
    await this.waitFor(badge.filter({ hasText: formatExactText(tag) }));
  }

  /**
   * Нажимает переключатель "Auto Share" строки профиля и дожидается PUT Generic с новым значением.
   * @param id Id профиля открытой папки.
   * @param isGeneric Новое значение автошары в запросе.
   * @returns Ответ стенда на PUT Generic.
   */
  async submitAutoShareSwitch(id: number, isGeneric: boolean): Promise<Response> {
    const path = `${data.api.profile}${id}${data.api.generic}`;
    const saved = this.startSlowResponseWait(`${path}?isGeneric=${isGeneric}`, (response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'PUT' &&
        url.pathname === path &&
        url.searchParams.get('isGeneric') === String(isGeneric)
      );
    });
    await this.click(this.getProfileAutoShareSwitch(id));
    return saved();
  }

  /**
   * Читает test-id, имя и компанию "Owner" всех загруженных строк таблицы одним запросом к DOM.
   * @returns Строки таблицы в порядке отображения.
   */
  async readShownRows(): Promise<Array<{ testId: string; name: string }>> {
    return this.contentRows.evaluateAll((elements) =>
      elements.map((row) => ({
        testId: row.getAttribute('test-id') ?? '',
        name: row.querySelector('.profile-name-link')?.getAttribute('title') ?? '',
      })),
    );
  }

  /**
   * Дожидается, пока таблица покажет строки первой порции списка, и соединяет их с данными ответа.
   * Ключ "Owner" — владелец исходного профиля (у собственных профилей пустой): так сортирует стенд.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param body Ответ API со списком папки.
   * @returns Строки первой порции в порядке отображения.
   */
  async readTableRows(tab: NestedTab, body: NestedListBody): Promise<TableRow[]> {
    const { folder: folderPrefix, profile: profilePrefix } = data.rowTestIdPrefix;
    const profiles = body.profiles ?? [];
    const servedFolders = (body.folders ?? []).map((folder) => `${folderPrefix}${folder.id}`);
    const servedProfiles = profiles.map((profile) => `${profilePrefix}${profile.id}`);
    const total = servedFolders.length + servedProfiles.length;
    const shown =
      await test.step(`Дождаться строк таблицы из ответа списка [вкладка=${tab}, строк=${total}]`, async () => {
        let rows: Array<{ testId: string; name: string }> = [];
        await expect(async () => {
          // Сравнивается порядок внутри групп: после пересортировки тот же набор ещё стоит в старом
          // порядке. Взаимное положение папок и профилей проверяет checkOrder.
          rows = (await this.readShownRows()).slice(0, total);
          const ids = rows.map((row) => row.testId);
          expect(ids.filter((id) => servedFolders.includes(id))).toEqual(servedFolders);
          expect(ids.filter((id) => servedProfiles.includes(id))).toEqual(servedProfiles);
          expect(ids.length).toBe(total);
        }).toPass({ timeout: data.listTimeoutMs });
        await this.loadingSpinner.waitFor({ state: 'detached', timeout: data.listTimeoutMs });
        return rows;
      });
    return shown.map((row): TableRow => {
      if (row.testId.startsWith(folderPrefix)) {
        const id = Number(row.testId.slice(folderPrefix.length));
        return { kind: 'folder', id, name: row.name, owner: '', rate: 0, created: 0 };
      }
      const id = Number(row.testId.slice(profilePrefix.length));
      const profile = profiles.find((item) => item.id === id);
      return {
        kind: 'profile',
        id,
        name: row.name,
        owner: profile?.originalEcuProfileCompany?.name ?? '',
        rate: profile?.rate?.sortOrder ?? Number.NaN,
        created: Date.parse(profile?.creationTime ?? ''),
      };
    });
  }

  /**
   * Дожидается ответа списка, мягко проверяет его сортировку и читает строки таблицы.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param listed Ожидание ответа API со списком папки.
   * @param expected Сортировка, которую должно было включить действие, и пункт Expected results.
   * @returns Таблица папки после загрузки списка.
   */
  async readSortedTable(
    tab: NestedTab,
    listed: Promise<Response>,
    expected?: { sortBy: string; dir: SortDirection; expectedResult: string },
  ): Promise<SortedTable> {
    const path = EcuProfileNestedFolderActionsPage.formatListApi(tab);
    const response = await test.step(`Дождаться списка папки [путь=${path}]`, () => listed);
    const url = new URL(response.url());
    const sortBy = url.searchParams.get('sortBy')?.toLowerCase() ?? data.defaultSort.sortBy;
    const dir = url.searchParams.get('sortDir')?.toLowerCase() ?? data.defaultSort.dir;
    this.currentSort = { sortBy, dir };
    if (expected) {
      const wanted = `${expected.sortBy} ${expected.dir}`;
      await this.recordCheck(
        `Проверить сортировку запроса списка [вкладка=${tab}, ожидается=${wanted}]`,
        async () => {
          expect.soft(`${sortBy} ${dir}`, `Сортировка списка ${tab} после действия`).toBe(wanted);
        },
        expected.expectedResult,
      );
    }
    const body = (await response.json()) as NestedListBody;
    return { tab, sortBy, dir, rows: await this.readTableRows(tab, body) };
  }

  /**
   * Сравнивает две строки по ключу сортировки.
   * @param left Первая строка.
   * @param right Вторая строка.
   * @param sortBy Значение sortBy.
   * @param collator Сравнение текста.
   * @returns Отрицательное, ноль или положительное число по возрастанию ключа.
   */
  static compareRows(
    left: TableRow,
    right: TableRow,
    sortBy: string,
    collator: Intl.Collator,
  ): number {
    if (sortBy === 'name') return collator.compare(left.name, right.name);
    if (sortBy === 'owner') return collator.compare(left.owner, right.owner);
    if (sortBy === 'rate') return left.rate - right.rate;
    return left.created - right.created;
  }

  /**
   * Строит эталонный порядок: подпапки выше профилей, профили (и подпапки при "Name") упорядочены
   * по ключу; при равных ключах сохраняется отображённый порядок.
   * @param rows Строки таблицы в порядке отображения.
   * @param sortBy Значение sortBy.
   * @param dir Направление сортировки.
   * @returns Строки в эталонном порядке.
   */
  static sortRows(rows: TableRow[], sortBy: string, dir: string): TableRow[] {
    const collator = new Intl.Collator(data.collatorLocale, { sensitivity: 'base' });
    const sign = dir === 'desc' ? -1 : 1;
    const folders = rows.filter((row) => row.kind === 'folder');
    const profiles = rows.filter((row) => row.kind === 'profile');
    if (sortBy === 'name') folders.sort((a, b) => sign * collator.compare(a.name, b.name));
    profiles.sort(
      (a, b) => sign * EcuProfileNestedFolderActionsPage.compareRows(a, b, sortBy, collator),
    );
    return [...folders, ...profiles];
  }

  /**
   * Формирует подпись строки для сравнения порядка: тип, имя и ключ сортировки профиля.
   * @param row Строка таблицы.
   * @param sortBy Значение sortBy.
   * @returns Подпись строки.
   */
  static formatRow(row: TableRow, sortBy: string): string {
    const label = `${row.kind} "${row.name}"`;
    if (row.kind === 'folder' || sortBy === 'name') return label;
    if (sortBy === 'owner') return `${label} owner="${row.owner}"`;
    if (sortBy === 'rate') return `${label} rate=${row.rate}`;
    return `${label} created=${new Date(row.created).toISOString()}`;
  }

  /**
   * Мягко проверяет порядок строк таблицы по правилу сортировки.
   * @param table Таблица папки после сортировки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkOrder(table: SortedTable, expectedResult: string): Promise<void> {
    const { tab, rows, sortBy, dir } = table;
    const actual = rows.map((row) => EcuProfileNestedFolderActionsPage.formatRow(row, sortBy));
    const expected = EcuProfileNestedFolderActionsPage.sortRows(rows, sortBy, dir).map((row) =>
      EcuProfileNestedFolderActionsPage.formatRow(row, sortBy),
    );
    await this.recordCheck(
      `Проверить порядок строк таблицы [вкладка=${tab}, sortBy=${sortBy}, sortDir=${dir}]`,
      async () => {
        expect
          .soft(actual, `Порядок строк ${tab} при сортировке ${sortBy} ${dir}`)
          .toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что у профилей таблицы есть ранг "Rate" и дата создания, а в группах есть и подпапки,
   * и профили: иначе проверка порядка прошла бы вхолостую.
   * @param rows Строки таблицы.
   */
  static assertSortKeys(rows: TableRow[]): void {
    const profiles = rows.filter((row) => row.kind === 'profile');
    if (!profiles.length || profiles.length === rows.length)
      throw new Error('Данные кейса: в таблице папки нет подпапок или профилей');
    const broken = profiles.filter((row) => Number.isNaN(row.rate) || Number.isNaN(row.created));
    if (broken.length)
      throw new Error(
        `Данные кейса: нет rate.sortOrder или creationTime у профилей ${broken.map((row) => row.id).join(', ')}`,
      );
  }

  /**
   * Открывает меню сортировки рядом с названием столбца и дожидается опций "Date Added".
   */
  async openSortMenu(): Promise<void> {
    await this.click(this.sortMenuIcon);
    await this.waitFor(this.getMenuItem(data.dateSort.options.desc));
    await this.waitFor(this.getMenuItem(data.dateSort.options.asc));
  }

  /**
   * Шаг 5: сортирует по "Name", "Owner", "Rate" (каждый дважды) и обоим вариантам "Date Added" и
   * после каждого ответа списка мягко проверяет порядок групп и строк внутри групп.
   * @param tab Вкладка открытой папки.
   * @param folderId Id открытой папки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkNestedSorts(tab: NestedTab, folderId: number, expectedResult: string): Promise<void> {
    for (const sortBy of data.sortClicks) {
      // Клик по активному столбцу меняет направление, по другому столбцу — включает возрастание.
      const dir: SortDirection =
        this.currentSort.sortBy === sortBy && this.currentSort.dir === 'asc' ? 'desc' : 'asc';
      const listed = this.trackFolderPageList(tab, folderId, sortBy);
      await this.click(this.getSortHeader(sortBy));
      const table = await this.readSortedTable(tab, listed, { sortBy, dir, expectedResult });
      EcuProfileNestedFolderActionsPage.assertSortKeys(table.rows);
      await this.checkOrder(table, expectedResult);
    }
    for (const dir of data.dateSort.dirs) {
      await this.openSortMenu();
      const { sortBy } = data.dateSort;
      const listed = this.trackFolderPageList(tab, folderId, sortBy);
      await this.click(this.getMenuItem(data.dateSort.options[dir]));
      const table = await this.readSortedTable(tab, listed, { sortBy, dir, expectedResult });
      await this.checkOrder(table, expectedResult);
    }
  }

  /**
   * Создаёт папку кейса и подпапку на PUBLIC, публикует в папку копии "AAT-REAL pub 3" и
   * "AAT-REAL pub 5", перемещает в неё расшаренный "AAT-REAL B rated" и назначает рейт-теги.
   */
  async preparePublicFolder(): Promise<void> {
    await this.openFolderPage('public', null);
    const folderId = await this.createCaseFolder('public', null, data.folderNames.publicFolder);
    this.caseFolderIds.publicFolder = folderId;
    await this.openFolderPage('public', folderId);
    this.caseFolderIds.publicSub = await this.createCaseFolder(
      'public',
      folderId,
      data.folderNames.publicSub,
    );
    for (const key of data.publicCopies) {
      const id = await this.createProfileCopy(this.getRecordedProfile(key), data.copyNames[key]);
      this.copyIds[key] = id;
      await this.publishToCaseFolder(id);
    }
    const shared = this.getRecordedProfile('bRated');
    this.sharedMoved = true;
    await this.submitProfileMove('public', shared.id, [data.folderNames.publicFolder]);
    await this.openFolderPage('public', folderId);
    for (const key of data.publicCopies)
      await this.applyRowRate(this.getCopy(key), data.rates[key]);
    await this.applyRowRate(shared, data.rates.bRated);
  }

  /**
   * Создаёт папку кейса и подпапку на DRAFT, черновые копии "AAT-REAL ECMTCM 1" и
   * "AAT-REAL ECM only" и перемещает копии в папку.
   */
  async prepareDraftFolder(): Promise<void> {
    await this.openFolderPage('draft', null);
    const folderId = await this.createCaseFolder('draft', null, data.folderNames.draftFolder);
    this.caseFolderIds.draftFolder = folderId;
    await this.openFolderPage('draft', folderId);
    this.caseFolderIds.draftSub = await this.createCaseFolder(
      'draft',
      folderId,
      data.folderNames.draftSub,
    );
    for (const key of data.draftCopies) {
      const id = await this.createProfileCopy(this.getRecordedProfile(key), data.copyNames[key]);
      this.copyIds[key] = id;
      await this.submitProfileMove('draft', id, [data.folderNames.draftFolder]);
    }
    await this.openFolderPage('draft', folderId);
    for (const key of data.draftCopies) await this.applyRowRate(this.getCopy(key), data.rates[key]);
  }

  /**
   * Выполняет Preconditions: вход техником A, запись состояния общих профилей, папки кейса на PUBLIC
   * и DRAFT с профилями и стартовая страница — папка кейса вкладки PUBLIC.
   */
  async prepareNestedFolderCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.recordCaseProfiles();
    await this.preparePublicFolder();
    await this.prepareDraftFolder();
    await this.openFolderPage('public', this.getCaseFolderId('publicFolder'));
  }

  /**
   * Закрывает открытые модальные окна и дропдауны без сохранения.
   */
  async closeCaseOverlays(): Promise<void> {
    if (!this.isPageReady) return;
    if (await this.openedModalClose.count()) {
      await this.click(this.openedModalClose.first());
      await this.checkElementCount(this.openedModalClose, 0);
    }
    if (await this.infoModalContent.count()) {
      await this.click(this.getModalButton('app-info-modal', data.menu.ok));
      await this.waitFor(this.infoModalContent, 'detached');
    }
    await this.closeOpenDropdowns();
  }

  /**
   * Закрывает открытый дропдаун кликом по заголовку портала.
   */
  async closeOpenDropdowns(): Promise<void> {
    if (!(await this.openedDropdowns.count())) return;
    await this.click(this.portalHeaderTitle);
    await this.checkElementCount(this.openedDropdowns, 0);
  }

  /**
   * Сбрасывает фильтр "Owner" и возвращает сортировку "Name" по возрастанию (состояние по умолчанию).
   */
  async resetCaseTableState(): Promise<void> {
    if (!this.isPageReady) return;
    await this.clearOwnerFilters();
    let table = await this.openFolderPage('public', null);
    // Из "Name" по убыванию клик даёт возрастание; из другого столбца первый клик — тоже возрастание.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (table.sortBy === 'name' && table.dir === 'asc') return;
      const listed = this.trackFolderPageList('public', null, 'name');
      await this.click(this.getSortHeader('name'));
      table = await this.readSortedTable('public', listed);
    }
    if (table.sortBy !== 'name' || table.dir !== 'asc')
      throw new Error(`Сортировка не сброшена: ${table.sortBy} ${table.dir}`);
  }

  /**
   * Возвращает "AAT-REAL B rated" в записанную исходную папку, если он перемещён.
   */
  async restoreSharedProfileFolder(): Promise<void> {
    const shared = this.recordedProfiles.bRated;
    if (!this.isPageReady || !shared || !this.sharedMoved) return;
    const caseFolder = this.caseFolderIds.publicFolder;
    if (caseFolder !== undefined) {
      const body = await this.fetchFolderList('public', caseFolder);
      if (!(body.profiles ?? []).some((profile) => profile.id === shared.id)) return;
    }
    await this.submitProfileMove('public', shared.id, shared.path);
  }

  /**
   * Удаляет копии кейса этого прогона (имя с меткой прогона) через INFO → 3dot → "Delete".
   */
  async deleteCaseCopies(): Promise<void> {
    if (!this.isPageReady) return;
    const tabs: Record<CopyKey, NestedTab> = {
      pub3: 'public',
      pub5: 'public',
      ecmtcm: 'draft',
      ecmOnly: 'draft',
    };
    await cleanUpAll(
      (Object.keys(this.copyIds) as CopyKey[]).map((key) => async () => {
        const id = this.copyIds[key];
        if (id === undefined || !isRunName(data.copyNames[key])) return;
        // Публикация могла не пройти: копия тогда осталась в DRAFT.
        const publicCopy = this.caseFolderIds.publicFolder;
        const published =
          tabs[key] === 'public' &&
          publicCopy !== undefined &&
          (await this.fetchFolderList('public', publicCopy)).profiles?.some(
            (item) => item.id === id,
          );
        await this.deleteProfileById(published ? 'public' : 'draft', id);
      }),
    );
  }

  /**
   * Проверяет через API, что в папке и её подпапках нет профилей; иначе удаление отменяется.
   * @param tab Вкладка папки.
   * @param folderId Id папки.
   */
  async assertFolderEmpty(tab: NestedTab, folderId: number): Promise<void> {
    const body = await this.fetchFolderList(tab, folderId);
    const names = (body.profiles ?? []).map((profile) => profile.name);
    if (names.length)
      throw new Error(
        `В папке ${folderId} вкладки ${tab} есть профили (${names.join(', ')}): папка не удаляется`,
      );
    for (const folder of body.folders ?? []) await this.assertFolderEmpty(tab, folder.id);
  }

  /**
   * Удаляет папку кейса (вместе с подпапкой) из корня Cal ID через 3dot строки → "Delete" → "Delete".
   * @param tab Вкладка папки.
   * @param key Папка кейса.
   */
  async deleteCaseFolder(tab: NestedTab, key: 'publicFolder' | 'draftFolder'): Promise<void> {
    const id = this.caseFolderIds[key];
    if (!this.isPageReady || id === undefined || !isRunName(data.folderNames[key])) return;
    await this.assertFolderEmpty(tab, id);
    await this.openFolderPage(tab, null);
    const row = this.getCaseFolderRow(id);
    await this.scrollToRow(row);
    await this.hover(row);
    await this.click(this.getFolderMenuButton(id));
    await this.click(this.getMenuItem(data.menu.delete));
    await this.checkText(this.folderModal.locator('app-modal-title'), data.deleteModalTitle);
    const deleted = this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
    await this.click(this.getFolderModalButton(data.menu.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, `удаление папки ${id} принято стендом`);
    await this.waitFor(row, 'detached');
  }

  /**
   * Шаг 1 (и его повтор в шаге 8): наводит курсор на профиль и подпапку и проверяет их строки и
   * кнопки 3dot.
   * @param profileId Id профиля.
   * @param subId Id подпапки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkRowMenus(profileId: number, subId: number, expectedResult: string): Promise<void> {
    const profileRow = this.getCaseProfileRow(profileId);
    const folderRow = this.getCaseFolderRow(subId);
    await this.checkVisibility([profileRow, folderRow], expectedResult);
    await this.hover(profileRow);
    await this.checkVisibility(this.getProfileMenuButton(profileId), expectedResult);
    await this.hover(folderRow);
    await this.checkVisibility(this.getFolderMenuButton(subId), expectedResult);
  }

  /**
   * Шаг 2: переключает "Auto Share" профиля и проверяет ответ стенда, подпись и isGeneric в API.
   * @param profile Копия кейса.
   * @param folderId Папка кейса, в которой лежит профиль.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkProfileAutoShareToggle(
    profile: RateTarget,
    folderId: number,
    expectedResult: string,
  ): Promise<void> {
    const before = await this.findListedProfile('public', folderId, profile.id);
    if (typeof before.isGeneric !== 'boolean')
      throw new Error(`У профиля ${profile.name} нет isGeneric в ответе списка`);
    const target = !before.isGeneric;
    const response = await this.submitAutoShareSwitch(profile.id, target);
    await this.checkEqual(
      response.ok(),
      true,
      `PUT Generic профиля ${profile.name} принят стендом`,
      expectedResult,
    );
    await this.checkText(
      this.getProfileAutoShareSwitch(profile.id),
      target ? data.autoShareLabels.on : data.autoShareLabels.off,
      expectedResult,
    );
    const after = await this.findListedProfile('public', folderId, profile.id);
    await this.checkEqual(
      after.isGeneric,
      target,
      `isGeneric профиля ${profile.name} в API`,
      expectedResult,
    );
  }

  /**
   * Шаг 3: нажимает "Auto Share" подпапки, проверяет окно "Auto Share Folder" и закрывает его X без сохранения.
   * @param subId Id подпапки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkFolderAutoShareModal(subId: number, expectedResult: string): Promise<void> {
    const folderSwitch = this.getFolderAutoShareSwitch(subId);
    const before =
      await test.step(`Прочитать состояние Auto Share подпапки [папка=${subId}]`, async () =>
        ((await folderSwitch.textContent()) ?? '').trim());
    await this.click(folderSwitch);
    await this.checkText(this.openedModalTitle, data.autoShareFolderTitle, expectedResult);
    await this.click(this.openedModalClose);
    await this.waitFor(this.openedModalTitle, 'detached');
    // Окно закрыто без сохранения: состояние подпапки не изменилось.
    await this.checkText(folderSwitch, formatExactText(before));
  }

  /**
   * Шаг 6: выбирает "Shared with me", затем "Created by me" и мягко сверяет строки таблицы с полным
   * списком папки: все подпапки и только профили выбранного владельца, подпапка на месте.
   * @param tab Вкладка открытой папки.
   * @param folderId Id открытой папки.
   * @param subId Id подпапки.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkNestedOwnerFilters(
    tab: NestedTab,
    folderId: number,
    subId: number,
    expectedResult: string,
  ): Promise<void> {
    const subLabel = `${data.rowTestIdPrefix.folder}${subId}`;
    for (const option of data.ownerOptions) {
      const table = await this.selectOwnerOption(tab, data.calId, option);
      const full = await this.fetchFolderList(tab, folderId);
      const expected = EcuProfileOwnerFilterPage.formatRowLabels(
        EcuProfileOwnerFilterPage.filterByOwner(full, option),
      ).sort();
      const actual = [...table.shownRows].sort();
      const where = `папки ${folderId} (${tab}) с фильтром ${option}`;
      await this.recordCheck(
        `Проверить строки вложенной папки с фильтром Owner [вкладка=${tab}, папка=${folderId}, фильтр=${option}]`,
        async () => {
          expect.soft(actual, `Строки ${where}`).toEqual(expected);
          expect.soft(actual, `Подпапка ${subId} в строках ${where}`).toContain(subLabel);
        },
        expectedResult,
      );
    }
  }

  /**
   * Шаг 7: нажимает "+ New", проверяет опции дропдауна и закрывает его без выбора.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkNewItemOptions(expectedResult: string): Promise<void> {
    await this.click(this.newItemButton);
    await this.checkVisibility(
      data.newOptions.map((option) => this.getNewOption(option)),
      expectedResult,
    );
    await this.closeOpenDropdowns();
  }

  /**
   * Сценарий AA-900316-001: во вложенной папке PUBLIC строки профиля и подпапки показывают 3dot,
   * "Auto Share" профиля переключается, у подпапки открывается "Auto Share Folder", рейт-тег меняется,
   * сортировка держит подпапки выше профилей, фильтр "Owner" не трогает подпапки, "+ New" содержит
   * три опции; то же (кроме public-only "Auto Share") во вложенной папке DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNestedFolderActions({
    nestedFolderPage: page,
    expectedResult,
  }: NestedFolderFixtures): Promise<void> {
    const { expected } = data;
    const pub3 = page.getCopy('pub3');
    const publicFolderId = page.getCaseFolderId('publicFolder');
    const publicSubId = page.getCaseFolderId('publicSub');

    // Шаг 1: навести курсор на профиль "AAT-REAL pub 3" (копия кейса) и подпапку.
    await page.checkRowMenus(pub3.id, publicSubId, expected.rows);

    // Шаг 2: переключить "Auto Share" у профиля.
    await page.checkProfileAutoShareToggle(pub3, publicFolderId, expected.autoShare);

    // Шаг 3: нажать "Auto Share" у подпапки.
    await page.checkFolderAutoShareModal(publicSubId, expected.folderModal);

    // Шаг 4: рейт-тег "Rate B" (плашка → тоггл → "Confirm").
    await page.applyRowRate(pub3, data.rates.step);
    await page.checkText(
      page.getRowRateBadge(pub3.id),
      formatExactText(data.rates.step),
      expected.rate,
    );

    // Шаг 5: сортировка по "Name", "Owner", "Rate" и обоим "Date Added".
    await page.checkNestedSorts('public', publicFolderId, expected.sort);

    // Шаг 6: фильтры "Shared with me" и "Created by me".
    await page.checkNestedOwnerFilters('public', publicFolderId, publicSubId, expected.filter);

    // Шаг 7: кнопка "+ New".
    await page.checkNewItemOptions(expected.newMenu);

    // Шаг 8: шаги 1 и 4–7 в папке "AA-900316 draft folder" для копии "AAT-REAL ECM only" и подпапки.
    const draftFolderId = page.getCaseFolderId('draftFolder');
    const draftSubId = page.getCaseFolderId('draftSub');
    const copy = page.getCopy('ecmOnly');
    await page.openFolderPage('draft', draftFolderId);
    await page.checkRowMenus(copy.id, draftSubId, expected.draft);
    await page.applyRowRate(copy, data.rates.step);
    await page.checkText(
      page.getRowRateBadge(copy.id),
      formatExactText(data.rates.step),
      expected.draft,
    );
    await page.checkNestedSorts('draft', draftFolderId, expected.draft);
    await page.checkNestedOwnerFilters('draft', draftFolderId, draftSubId, expected.draft);
    await page.checkNewItemOptions(expected.draft);
    // 8.1: public-only контролов "Auto Share" в строках draft-папки нет.
    await page.checkElementCount(page.autoShareControls, 0, expectedResult);
  }
}
