import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_MAP_SEARCH as data } from '../testdata/ecuMapSearch.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type MapSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapSearchFixtures.w5.js').test>[2]
>[0];

/** Состояние фильтра дерева мап: число мап всего, не скрытых поиском и совпадающих по имени. */
type TreeFilterState = {
  total: number;
  shown: number;
  nameMatches: number;
  nameMatchesShown: number;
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
 * Проверяет в браузере, что фильтр поиска скрыл хотя бы один узел дерева мап.
 * @returns Признак скрытого узла.
 */
function hasFilteredTreeNode(): boolean {
  for (const node of document.querySelectorAll<HTMLElement>('.root-catalog .catalog'))
    if (node.style.display === 'none') return true;
  return false;
}

/**
 * Считает в браузере мапы дерева (узлы без дочерних узлов): всего, не скрытые поиском (display: none
 * на самом узле или на предке), совпадающие с запросом по имени.
 * @param pattern Источник и флаги регулярного выражения совпадения имени.
 * @param pattern.source Источник регулярного выражения.
 * @param pattern.flags Флаги регулярного выражения.
 * @returns Состояние фильтра дерева.
 */
function countTreeFilter(pattern: { source: string; flags: string }): TreeFilterState {
  const match = new RegExp(pattern.source, pattern.flags);
  const state: TreeFilterState = { total: 0, shown: 0, nameMatches: 0, nameMatchesShown: 0 };
  for (const node of document.querySelectorAll('.root-catalog .catalog')) {
    if (node.querySelector(':scope > [id$="_groups"] .catalog')) continue;
    let shown = true;
    for (
      let item: Element | null = node;
      item;
      item = item.parentElement?.closest('.catalog') ?? null
    )
      if ((item as HTMLElement).style.display === 'none') shown = false;
    const named = match.test(
      node.querySelector(':scope > .menu-item-name .name-fullname')?.textContent ?? '',
    );
    state.total += 1;
    if (shown) state.shown += 1;
    if (named) state.nameMatches += 1;
    if (named && shown) state.nameMatchesShown += 1;
  }
  return state;
}

/**
 * ECU Editor черновой копии профиля: поиск мап в режимах фильтра дерева "All maps" и "Favorites";
 * подготовка и уборка кейса AA-900745-001. Только UI: источник копии ищется прокруткой папки Cal ID
 * с догрузкой порций, черновик этого прогона удаляется по id через 3dot вкладки INFO.
 */
export class EcuMapSearchPage extends EcuProfileBinaryDownloadPage {
  /** Запрос введён в поиск мап этим прогоном. */
  private searchTyped = false;

  /** Мапа EOM0 добавлена в "Favorites" этим прогоном. */
  private favoriteSet = false;

  /** Идентификатор черновой копии этого прогона (из адреса редактора после "Create"). */
  private draftId: number | undefined;

  /** Кнопка "Create" окна "Create editable copy" нажата этим прогоном. */
  private copyRequested = false;

  /**
   * Возвращает вкладку ECU Editor: копия открывается в основной вкладке сразу после создания.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    return this.page;
  }

  /**
   * Возвращает идентификатор черновой копии кейса.
   * @returns Идентификатор профиля.
   */
  get caseDraftId(): number {
    if (this.draftId === undefined) throw new Error('Черновая копия кейса не создана');
    return this.draftId;
  }

  /**
   * Находит кнопку "READ-ONLY MODE" редактора публичного профиля.
   * @returns Локатор кнопки.
   */
  get readOnlyButton(): Locator {
    return this.page.locator('.readonly-container');
  }

  /**
   * Находит поле "PROFILE NAME" окна "Create editable copy".
   * @returns Локатор поля имени.
   */
  get editableCopyNameInput(): Locator {
    return this.page.locator(`${data.copyModalHost} input[formcontrolname="name"]`);
  }

  /**
   * Находит кнопку "Create" окна "Create editable copy".
   * @returns Локатор кнопки.
   */
  get copyCreateButton(): Locator {
    return this.page
      .locator(`${data.copyModalHost} app-button`)
      .filter({ hasText: formatExactText(data.createButton) });
  }

  /**
   * Находит признак режима редактирования в шапке редактора (элемент нулевого размера).
   * @returns Локатор контейнера статуса.
   */
  get editStatus(): Locator {
    return this.editorPage.locator('.ecu-editor-status .status-container');
  }

  /**
   * Находит корень "ECM MAPS" дерева мап редактора.
   * @returns Локатор корня дерева.
   */
  get mapRoot(): Locator {
    return this.editorPage.locator('.root-catalog').filter({
      has: this.editorPage.locator('.nav-menu-header', {
        hasText: formatExactText(data.mapRoot),
      }),
    });
  }

  /**
   * Находит имя открытой мапы в её заголовке.
   * @returns Локатор имени мапы.
   */
  get openedMapName(): Locator {
    return this.editorPage.locator('.map-header-container .map-name');
  }

  /**
   * Находит звезду "Favorites" в заголовке открытой мапы; класс disabled — мапа не в избранном.
   * @returns Локатор звезды.
   */
  get favoriteStar(): Locator {
    return this.editorPage.locator('.map-header-container a.favorite-button');
  }

  /**
   * Находит кнопку фильтра дерева мап (All maps / Custom tiers / Favorites).
   * @returns Локатор кнопки фильтра.
   */
  get mapFilterButton(): Locator {
    return this.editorPage.locator('#main-menu-screen-filter .dropdown-toggle');
  }

  /**
   * Находит пункт меню фильтра дерева мап по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getMapFilterItem(text: string): Locator {
    return this.editorPage
      .locator('#main-menu-screen-filter > ul.dropdown-menu > li')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит список "Favorites" дерева мап.
   * @returns Локатор контейнера избранного.
   */
  get favoritesList(): Locator {
    return this.editorPage.locator('#main_menu_favorites_container');
  }

  /**
   * Находит отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профилей (не папок) в таблице текущей папки по точному имени.
   * @param name Имя профиля.
   * @returns Локатор строк.
   */
  getProfileRowsByName(name: string): Locator {
    return this.page.locator(`app-table-body-row[test-id^="${data.profileRowIdPrefix}"]`).filter({
      has: this.page.locator('.profile-name-link').filter({ hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит узел дерева мап по пути имён от корня "ECM MAPS".
   * @param path Имена узлов от корня.
   * @returns Локатор узла (.catalog).
   */
  getTreeNode(path: string[]): Locator {
    let node = this.mapRoot;
    for (const name of path) {
      node = node
        .locator('[id$="_groups"]')
        .first()
        .locator(':scope > .catalog')
        .filter({
          has: this.editorPage.locator(':scope > .menu-item-name .name-fullname', {
            hasText: formatExactText(name),
          }),
        });
    }
    return node;
  }

  /**
   * Читает id профиля из test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.slice(data.profileRowIdPrefix.length));
    if (!testId.startsWith(data.profileRowIdPrefix) || !Number.isInteger(id)) {
      throw new Error(`Строка профиля без id: test-id=${testId}`);
    }
    return id;
  }

  /**
   * Сразу подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод запроса.
   * @param path Начало пути (строка) или шаблон пути запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(method: string, path: string | RegExp): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        if (response.request().method() !== method) return false;
        return typeof path === 'string' ? pathname.startsWith(path) : path.test(pathname);
      },
      { timeout: data.editorTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа стенда [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Нажимает элемент с тайм-аутом загрузки редактора: занятый загрузкой редактор и список профилей под
   * нагрузкой стенда обрабатывают клик дольше тайм-аута метода по умолчанию.
   * @param locator Локатор элемента.
   */
  async clickSlowly(locator: Locator): Promise<void> {
    await test.step(`Нажать элемент [локатор=${locator}, ожидание=${data.editorTimeoutMs}]`, () =>
      locator.click({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Дожидается элемента с тайм-аутом загрузки редактора.
   * @param locator Локатор элемента.
   */
  async waitForEditorElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента редактора [локатор=${locator}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в папке Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.listRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.listRows.last().hover({ timeout: data.editorTimeoutMs });
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.listRows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля.
   * Если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   * @returns true, если строка отрисована.
   */
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<boolean> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.startAppResponseWait('GET', data.api.listPortion);
      await this.openRoute(`${route}${data.routes.folderQuery}`);
      const response = await listed().catch(() => undefined);
      if (!response?.ok()) continue;
      await this.listRows
        .first()
        .waitFor({ timeout: data.listPortionTimeoutMs })
        .catch(() => undefined);
      await this.scrollToListRow(row.first());
      if ((await row.count()) > 0) return true;
    }
    return false;
  }

  /**
   * Выполняет вход техником A; если стенд потерял клик "Access now" и оставил выбор портала,
   * выбирает портал TECHNICIAN ещё раз.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (!this.page.url().includes(data.routes.onboarding)) throw error;
      await this.click(this.page.getByText('Access now', { exact: true }).first());
      await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, () =>
        this.page.waitForURL(
          (url) =>
            url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
          { timeout: data.editorTimeoutMs, waitUntil: 'commit' },
        ));
    }
  }

  /**
   * Находит id профиля-источника по его строке в папке Cal ID на вкладке PUBLIC.
   * @returns Идентификатор источника.
   */
  async findSourceId(): Promise<number> {
    const rows = this.getProfileRowsByName(data.sourceProfileName);
    await this.openFolderAtRow('public', rows);
    // Одноимённые профили сделали бы выбор источника случайным; при сортировке по имени они стоят рядом.
    await this.checkElementCount(rows, 1);
    return this.readRowProfileId(rows);
  }

  /**
   * Создаёт черновую копию источника в ECU Editor: "READ-ONLY MODE" → "PROFILE NAME" → "Create";
   * редактор сразу открывает копию в этой же вкладке.
   */
  async createCaseDraft(): Promise<void> {
    const sourceId = await this.findSourceId();
    const sourcePath = `${data.routes.editor}${sourceId}`;
    await this.openRoute(sourcePath);
    await test.step(`Дождаться кнопки режима только чтения [профиль=${sourceId}]`, () =>
      this.readOnlyButton.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await this.click(this.readOnlyButton);
    await this.fill(this.editableCopyNameInput, data.profileName);
    await this.checkValue(this.editableCopyNameInput, data.profileName);
    const created = this.startAppResponseWait('POST', data.api.copyProfile);
    this.copyRequested = true;
    await this.click(this.copyCreateButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание копии принято стендом');
    const request = response.request().postDataJSON() as { parentECUProfileId?: number };
    await this.checkEqual(request.parentECUProfileId, sourceId, 'копия создана из источника');
    // Редактор сразу переходит на копию: id копии берётся из её адреса.
    await test.step(`Дождаться редактора копии [источник=${sourcePath}]`, () =>
      this.page.waitForURL(
        (url) => url.pathname.startsWith(data.routes.editor) && url.pathname !== sourcePath,
        { timeout: data.editorTimeoutMs },
      ));
    const id = Number(new URL(this.page.url()).pathname.slice(data.routes.editor.length));
    await this.checkEqual(Number.isInteger(id), true, 'id копии в адресе редактора');
    this.draftId = id;
  }

  /**
   * Раскрывает узел дерева, если его группа скрыта: в только что открытом редакторе клик
   * обрабатывается с задержкой, повторный клик по раскрытому узлу свернул бы его.
   * @param title Заголовок узла.
   * @param groups Контейнер дочерних узлов.
   */
  async expandTreeNode(title: Locator, groups: Locator): Promise<void> {
    await test.step(`Открыть узел дерева мап [локатор=${title}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible())) await title.click();
        await groups.waitFor({ state: 'visible', timeout: data.treeNodeTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу в дереве "ECM MAPS" по пути имён, раскрывая промежуточные узлы.
   * @param path Имена узлов от корня до мапы.
   * @param name Имя мапы в заголовке после открытия.
   */
  async selectMap(path: string[], name: string): Promise<void> {
    await this.expandMapPath(path);
    await this.clickSlowly(this.getTreeNode(path).locator(':scope > .menu-item-name'));
    await this.waitForEditorElement(this.openedMapName.filter({ hasText: formatExactText(name) }));
  }

  /**
   * Добавляет открытую мапу в "Favorites" звездой в её заголовке; выбор сохраняется сразу.
   */
  async addOpenedMapToFavorites(): Promise<void> {
    await this.checkClass(this.favoriteStar, /\bdisabled\b/);
    const saved = this.startAppResponseWait('PUT', `${data.api.favorite}${this.caseDraftId}/`);
    await this.clickSlowly(this.favoriteStar);
    await this.checkEqual((await saved()).ok(), true, 'добавление в Favorites принято стендом');
  }

  /**
   * Показывает список "Favorites" в левой секции через фильтр дерева мап.
   */
  async showFavorites(): Promise<void> {
    await this.selectMapFilter(data.filters.favorites);
    await this.waitForEditorElement(this.favoritesList);
  }

  /**
   * Находит id черновой копии этого прогона: из адреса редактора или, если "Create" нажата, а адрес
   * прочитать не удалось, — из строки DRAFT с именем этого прогона (метка прогона делает имя уникальным).
   * @returns Идентификатор копии либо undefined, если копии нет.
   */
  async findCaseDraftId(): Promise<number | undefined> {
    if (this.draftId !== undefined) return this.draftId;
    if (!this.copyRequested) return undefined;
    const rows = this.getProfileRowsByName(data.profileName);
    if (!(await this.openFolderAtRow('draft', rows))) return undefined;
    return this.readRowProfileId(rows.first());
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete" в окне "DELETE 1 ITEM".
   * Профиль ищется на вкладках DRAFT и PUBLIC; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['draft', 'public'] as const) {
      const path = `/wp/ecuProfile/list/${folder}/${data.calId}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        this.page.goto(new URL(path, this.page.url()).href, { timeout: data.editorTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.editorTimeoutMs }).then(() => true),
        this.page
          .waitForURL(data.routes.notFound, { timeout: data.editorTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.clickSlowly(menuButton);
      await this.clickSlowly(this.getMenuItem(data.options.delete));
      const deleted = this.startAppResponseWait('DELETE', data.api.deleteItems);
      await this.clickSlowly(
        this.page
          .locator('app-delete-ecu-item-modal app-button')
          .filter({ hasText: formatExactText(data.options.delete) }),
      );
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет черновую копию этого прогона по id.
   */
  async deleteCaseDraft(): Promise<void> {
    if (this.page.isClosed()) return;
    const id = await this.findCaseDraftId();
    if (id === undefined) return;
    await this.deleteOwnProfileById(id);
    this.draftId = undefined;
    this.copyRequested = false;
  }

  /**
   * Находит поле поиска мап левой секции редактора.
   * @returns Локатор поля поиска.
   */
  get mapSearchInput(): Locator {
    return this.editorPage.locator(data.locators.search);
  }

  /**
   * Находит видимые записи списка "Favorites".
   * @returns Локатор видимых записей избранного.
   */
  get visibleFavoriteItems(): Locator {
    return this.favoritesList.locator(data.locators.favoriteItem).filter({ visible: true });
  }

  /**
   * Находит плейсхолдер "Nothing is found" списка "Favorites".
   * @returns Локатор плейсхолдера.
   */
  get favoritesNotFound(): Locator {
    return this.editorPage.locator(data.locators.favoritesNotFound);
  }

  /**
   * Находит запись мапы в списке "Favorites" по полному имени (во время поиска имя показано по частям
   * с подсветкой совпадения, а полное имя скрыто).
   * @param name Имя мапы.
   * @returns Локатор записи избранного.
   */
  getFavoriteItem(name: string): Locator {
    return this.favoritesList.locator(data.locators.favoriteItem).filter({
      has: this.editorPage.locator(data.locators.fullName, { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит заголовок мапы в дереве "ECM MAPS" по пути имён.
   * @param path Имена узлов от корня до мапы.
   * @returns Локатор заголовка узла.
   */
  getTreeTitle(path: string[]): Locator {
    return this.getTreeNode(path).locator(':scope > .menu-item-name');
  }

  /**
   * Выполняет Preconditions: вход техником A, черновая копия, ECU Editor с открытой копией и мапа
   * "Torque to Fuel Qty (EOM0)" в "Favorites".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    // После "Create" окна "Create editable copy" редактор сразу открывает копию в этой же вкладке.
    await this.createCaseDraft();
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    await this.checkElementCount(this.editStatus, 1);
    await this.selectMap(data.favoriteMap.path, data.favoriteMap.name);
    await this.addOpenedMapToFavorites();
    this.favoriteSet = true;
  }

  /**
   * Исключает мапу EOM0 из "Favorites", если её добавил этот прогон: звезда в заголовке открытой мапы
   * (снятие стенд выполняет запросом DELETE к адресу favorite).
   */
  async removeFavoriteIfSet(): Promise<void> {
    if (!this.favoriteSet) return;
    const { name, path } = data.favoriteMap;
    // Смена фильтра дерева закрывает открытую мапу, а в режиме "Favorites" дерево "ECM MAPS" скрыто.
    if (!(await this.openedMapName.filter({ hasText: formatExactText(name) }).isVisible())) {
      await this.selectMapFilter(data.filters.allMaps);
      await this.selectMap(path, name);
    }
    const saved = this.startAppResponseWait('DELETE', `${data.api.favorite}${this.caseDraftId}/`);
    await this.clickSlowly(this.favoriteStar);
    await this.checkEqual((await saved()).ok(), true, 'исключение из Favorites принято стендом');
    await this.checkClass(this.favoriteStar, /\bdisabled\b/);
    this.favoriteSet = false;
  }

  /**
   * Переключает фильтр дерева мап на указанный режим.
   * @param filter Пункт фильтра: "All maps" или "Favorites".
   */
  async selectMapFilter(filter: string): Promise<void> {
    await this.clickSlowly(this.mapFilterButton);
    await this.clickSlowly(this.getMapFilterItem(filter));
  }

  /**
   * Вводит запрос в поиск мап посимвольно: редактор фильтрует дерево по событиям клавиатуры, а не по
   * программной подстановке значения.
   * @param query Поисковый запрос.
   */
  async fillMapSearch(query: string): Promise<void> {
    await this.waitForEditorElement(this.mapSearchInput);
    this.searchTyped = true;
    await test.step(`Заполнить поле поиска мап посимвольно [запрос=${query}]`, () =>
      this.mapSearchInput.pressSequentially(query));
    await this.checkValue(this.mapSearchInput, query);
  }

  /**
   * Очищает поиск мап: пустое значение и клавиша Backspace, по которой редактор снимает фильтр.
   */
  async clearMapSearch(): Promise<void> {
    if (!this.searchTyped) return;
    await this.fill(this.mapSearchInput, '');
    await this.press(this.mapSearchInput, 'Backspace');
    await this.checkValue(this.mapSearchInput, '');
    this.searchTyped = false;
  }

  /**
   * Читает состояние фильтра дерева мап после поиска: узлы, скрытые поиском, получают display: none
   * (сами или через предка). Ждёт, пока фильтр скроет часть мап, затем считает мапы одним проходом DOM.
   * @param pattern Совпадение имени мапы с запросом.
   * @returns Число мап всего, не скрытых поиском, совпадающих по имени и совпадающих среди не скрытых.
   */
  async readTreeFilterState(pattern: RegExp): Promise<TreeFilterState> {
    const arg = { source: pattern.source, flags: pattern.flags };
    return test.step(`Прочитать состояние фильтра дерева мап [запрос=${pattern}]`, async () => {
      // Если фильтр не сработает, ожидание истечёт, а проверки 1.1 покажут фактическое состояние дерева.
      await this.editorPage
        .waitForFunction(hasFilteredTreeNode, undefined, { timeout: data.filterTimeoutMs })
        .catch(() => undefined);
      return this.editorPage.evaluate(countTreeFilter, arg);
    });
  }

  /**
   * Раскрывает в дереве путь до мапы, не открывая саму мапу.
   * @param path Имена узлов от корня до мапы.
   */
  async expandMapPath(path: string[]): Promise<void> {
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    for (let depth = 1; depth < path.length; depth += 1) {
      const node = this.getTreeNode(path.slice(0, depth));
      await this.expandTreeNode(
        node.locator(':scope > .menu-item-name'),
        node.locator('[id$="_groups"]').first(),
      );
    }
  }

  /**
   * Читает видимый текст записей "Favorites".
   * @returns Тексты видимых записей.
   */
  async readVisibleFavoriteTexts(): Promise<string[]> {
    return test.step(`Прочитать видимые записи избранного [локатор=${this.visibleFavoriteItems}]`, async () =>
      (await this.visibleFavoriteItems.allInnerTexts()).map((text) =>
        text.replace(/\s+/g, ' ').trim(),
      ));
  }

  /**
   * Выполняет Cleanup: очистка поиска, исключение EOM0 из "Favorites", удаление копии этого прогона
   * по id; ошибка одного шага не пропускает следующие.
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.clearMapSearch(),
      () => this.removeFavoriteIfSet(),
      () => this.deleteCaseDraft(),
    ]);
  }

  /**
   * Сценарий AA-900745-001: поиск "Torque" показывает совпадающие мапы среди всех мап и в "Favorites".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapSearch({
    mapSearchPage: page,
    expectedResult,
  }: MapSearchFixtures): Promise<void> {
    const { expected, favoriteMap } = data;

    // Шаг 1: "Torque" в поиске мап раздела "All maps".
    await page.selectMapFilter(data.filters.allMaps);
    await page.fillMapSearch(data.query);

    // 1.1 — мапы с "Torque" в названии отображаются среди всех мап, остальное дерево отфильтровано.
    const state = await page.readTreeFilterState(data.queryPattern);
    await page.checkMinimum(
      state.nameMatches,
      1,
      'мапы с "Torque" в названии есть в дереве',
      expected.allMaps,
    );
    await page.checkEqual(
      state.nameMatchesShown,
      state.nameMatches,
      'все мапы с "Torque" в названии остаются в выдаче поиска',
      expected.allMaps,
    );
    await page.checkBelow(
      state.shown,
      state.total,
      'поиск скрыл несовпадающие мапы',
      expected.allMaps,
    );
    await page.expandMapPath(favoriteMap.path);
    const treeTitle = page.getTreeTitle(favoriteMap.path);
    await page.checkVisibility(treeTitle, expected.allMaps);
    await page.checkText(
      treeTitle.locator(data.locators.highlight),
      data.highlightText,
      expected.allMaps,
    );

    // Шаг 2: "Torque" в поиске мап раздела "Favorites" (поле общее — запрос вводится заново).
    await page.clearMapSearch();
    await page.showFavorites();
    await page.fillMapSearch(data.query);

    // 2.1 — мапы с "Torque" в названии отображаются среди мап в "Favorites".
    const favorite = page.getFavoriteItem(favoriteMap.name);
    await page.checkVisibility(favorite, expected.favorites);
    await page.checkText(
      favorite.locator(data.locators.highlight),
      data.highlightText,
      expected.favorites,
    );
    await page.checkElementCount(
      page.favoritesNotFound.filter({ visible: true }),
      0,
      expected.favorites,
    );
    const texts = await page.readVisibleFavoriteTexts();
    await page.checkContains(texts, favoriteMap.name, 'видимые мапы Favorites', expected.favorites);
    await page.checkEqual(
      texts.filter((text) => !data.queryPattern.test(text)).join('; '),
      '',
      'видимые мапы Favorites без "Torque" в названии',
      expectedResult,
    );
  }
}
