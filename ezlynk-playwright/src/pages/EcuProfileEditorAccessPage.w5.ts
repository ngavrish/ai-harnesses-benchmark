import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_EDITOR_ACCESS as data } from '../testdata/ecuProfileEditorAccess.w5.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type EditorAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileEditorAccessFixtures.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor черновой копии профиля (отдельная вкладка браузера): дерево мап, "Favorites", таблица мапы,
 * панель "Notes", меню профиля и "Manage tiers"; подготовка и уборка кейса AA-900673-001.
 */
export class EcuProfileEditorAccessPage extends EcuProfileCreationPage {
  /** Вкладка ECU Editor, открытая пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор черновой копии кейса. */
  private draftId: number | undefined;

  /** Мапа EOM0 добавлена в "Favorites" этим прогоном. */
  private favoriteAdded = false;

  /** Кнопка "Create" окна "Create editable copy" нажата этим прогоном. */
  private copyRequested = false;

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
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
   * Возвращает имя черновой копии кейса с меткой прогона; подклассы задают имя своего кейса.
   * @returns Имя черновой копии.
   */
  protected get caseProfileName(): string {
    return data.profileName;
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
    return this.page.locator('app-ecu-profile-editable-copy-modal input[formcontrolname="name"]');
  }

  /**
   * Находит признак режима редактирования в шапке редактора (элемент нулевого размера).
   * @returns Локатор контейнера статуса.
   */
  get editStatus(): Locator {
    return this.editorPage.locator('.ecu-editor-status .status-container');
  }

  /**
   * Находит кнопку "READ-ONLY MODE" открытого редактора.
   * @returns Локатор кнопки режима только чтения.
   */
  get editorReadOnlyButton(): Locator {
    return this.editorPage.locator('.readonly-container');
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
   * Находит мапу в списке "Favorites" по имени.
   * @param name Имя мапы.
   * @returns Локатор имени мапы в избранном.
   */
  getFavoriteMap(name: string): Locator {
    return this.favoritesList
      .locator('.menu-item-name.map-favorites .name-fullname')
      .filter({ hasText: formatExactText(name) });
  }

  /**
   * Находит таблицу значений открытой табличной мапы.
   * @returns Локатор контейнера таблицы.
   */
  get mapTable(): Locator {
    return this.editorPage.locator('#sheet-z-container');
  }

  /**
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active #adjustInput');
  }

  /**
   * Находит кнопку "View options" заголовка мапы.
   * @returns Локатор кнопки.
   */
  get viewOptionsButton(): Locator {
    return this.editorPage.locator('.map-header-options .filter-options .dropdown-toggle');
  }

  /**
   * Находит чекбокс "Notes" меню "View options".
   * @returns Локатор чекбокса.
   */
  get notesOptionInput(): Locator {
    return this.editorPage.locator('#noteOption');
  }

  /**
   * Находит подпись чекбокса "Notes" меню "View options".
   * @returns Локатор подписи.
   */
  get notesOptionLabel(): Locator {
    return this.editorPage
      .locator('label[for="noteOption"]')
      .filter({ hasText: formatExactText(data.notesOption) });
  }

  /**
   * Находит панель "Notes" открытой мапы.
   * @returns Локатор панели.
   */
  get notesPanel(): Locator {
    return this.editorPage.locator('.notes-panel');
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.editorPage.locator('.ecu-editor-main-menu .dropdown-toggle');
  }

  /**
   * Находит пункт меню профиля в шапке ECU Editor.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getProfileMenuItem(text: string): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит заголовок экрана "Manage tiers".
   * @returns Локатор заголовка.
   */
  get manageTiersTitle(): Locator {
    return this.editorPage.locator('.manage-tiers-menu-title');
  }

  /**
   * Находит видимый текст плейсхолдера об обращении в службу поддержки EzLynk.
   * @returns Локатор видимых совпадений текста.
   */
  get supportPlaceholder(): Locator {
    return this.editorPage.getByText(data.supportPlaceholder).filter({ visible: true });
  }

  /**
   * Находит кнопку "Exit" редактора.
   * @returns Локатор кнопки выхода.
   */
  get exitButton(): Locator {
    return this.editorPage.locator('.ecu-editor-exit-menu__button');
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
   * Находит ячейку таблицы мапы по индексам строки и столбца.
   * @param row Индекс строки.
   * @param column Индекс столбца.
   * @returns Локатор ячейки.
   */
  getCell(row: number, column: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-${row}-${column}`);
  }

  /**
   * Ставит ожидание ответа API портала до действия, которое его вызывает.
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
   * Ставит ожидание ответа API редактора до действия, которое его вызывает.
   * @param method HTTP-метод.
   * @param prefix Начало пути запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startEditorApiWait(method: string, prefix: string): () => Promise<Response> {
    const pending = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.apiTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа редактора [путь=${prefix}]`, () => pending);
  }

  /**
   * Нажимает элемент с тайм-аутом загрузки редактора: занятый сохранением или загрузкой редактор и
   * список профилей под нагрузкой стенда обрабатывают клик дольше тайм-аута метода по умолчанию.
   * @param locator Локатор элемента.
   */
  async clickSlowly(locator: Locator): Promise<void> {
    await test.step(`Нажать элемент [локатор=${locator}, ожидание=${data.editorTimeoutMs}]`, () =>
      locator.click({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Наводит указатель на элемент с тайм-аутом загрузки редактора (см. clickSlowly).
   * @param locator Локатор элемента.
   */
  async hoverSlowly(locator: Locator): Promise<void> {
    await test.step(`Навести указатель на элемент [локатор=${locator}, ожидание=${data.editorTimeoutMs}]`, () =>
      locator.hover({ timeout: data.editorTimeoutMs }));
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
   * Создаёт черновую копию источника в ECU Editor: "READ-ONLY MODE" → "PROFILE NAME" → "Create".
   */
  async createCaseDraft(): Promise<void> {
    const matches = [findSeededProfile(data.sourceProfileName)].filter(
      (profile) => profile !== undefined,
    );
    // Одноимённые профили сделали бы выбор источника случайным.
    if (matches.length !== 1)
      throw new Error(`Профилей "${data.sourceProfileName}" в PUBLIC: ${matches.length}`);
    const sourceId = matches[0]?.id ?? 0;
    await this.openRoute(`${data.routes.editor}${sourceId}`);
    await test.step(`Дождаться кнопки режима только чтения [профиль=${sourceId}]`, () =>
      this.readOnlyButton.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await this.click(this.readOnlyButton);
    await this.fill(this.editableCopyNameInput, this.caseProfileName);
    await this.checkValue(this.editableCopyNameInput, this.caseProfileName);
    const created = this.startApiWait('POST', data.api.copyProfile);
    this.copyRequested = true;
    await this.click(this.getModalButton('app-ecu-profile-editable-copy-modal', data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание копии принято стендом');
    const request = response.request().postDataJSON() as { parentECUProfileId?: number };
    await this.checkEqual(request.parentECUProfileId, sourceId, 'копия создана из источника');
    // Тело ответа недоступно: редактор сразу переходит на копию. Id копии берётся из её адреса.
    const sourcePath = `${data.routes.editor}${sourceId}`;
    await test.step(`Дождаться редактора копии [источник=${sourcePath}]`, () =>
      this.page.waitForURL(
        (url) => url.pathname.startsWith(data.routes.editor) && url.pathname !== sourcePath,
        { timeout: data.editorTimeoutMs },
      ));
    this.draftId = Number(new URL(this.page.url()).pathname.slice(data.routes.editor.length));
    await this.checkEqual(Number.isInteger(this.draftId), true, 'id копии в адресе редактора');
  }

  /**
   * Находит id черновой копии кейса: созданной этим прогоном или найденной по имени с меткой прогона.
   * @returns Идентификатор копии либо undefined, если копии нет.
   */
  async findCaseDraftId(): Promise<number | undefined> {
    if (this.draftId !== undefined) return this.draftId;
    // Копию ищут по имени, только если "Create" уже нажата, а id прочитать не удалось.
    if (!this.copyRequested) return undefined;
    const drafts = await this.readProfileList('draft');
    return drafts.find(
      (profile) => profile.name === this.caseProfileName && isRunName(profile.name),
    )?.id;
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
      await this.openTechnicianPortal();
    }
  }

  /**
   * Нажимает "Access now" портала TECHNICIAN на странице выбора портала и дожидается выхода из неё.
   */
  async openTechnicianPortal(): Promise<void> {
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, () =>
      this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.apiTimeoutMs, waitUntil: 'commit' },
      ));
  }

  /**
   * Выполняет Preconditions: вход техником A, черновая копия кейса, стартовая страница "ECU Profiles".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.createCaseDraft();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Открывает черновую копию в ECU Editor: вкладка DRAFT папки Cal ID → 3dot строки → "Open in Editor";
   * редактор открывается в новой вкладке браузера.
   */
  async openCaseDraftInEditor(): Promise<void> {
    await this.openFolder('draft');
    const row = this.getProfileRowById(this.caseDraftId);
    await this.scrollToProfileRow(row);
    await this.hoverSlowly(row);
    await this.clickSlowly(row.locator('app-context-menu .dropdown-icon'));
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.clickSlowly(this.getMenuItem(data.options.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseDraftId}]`, () =>
      opened);
    this.editor = editor;
    await test.step(`Дождаться адреса ECU Editor [путь=${data.routes.editor + this.caseDraftId}]`, () =>
      editor.waitForURL((url) => url.pathname === `${data.routes.editor}${this.caseDraftId}`, {
        timeout: data.editorTimeoutMs,
      }));
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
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
    await this.clickSlowly(this.getTreeNode(path).locator(':scope > .menu-item-name'));
    await this.waitForEditorElement(this.openedMapName.filter({ hasText: formatExactText(name) }));
  }

  /**
   * Добавляет открытую мапу в "Favorites" звездой в её заголовке; выбор сохраняется сразу.
   */
  async addOpenedMapToFavorites(): Promise<void> {
    await this.checkClass(this.favoriteStar, /\bdisabled\b/);
    const saved = this.startEditorApiWait('PUT', `${data.api.favorite}${this.caseDraftId}/`);
    await this.click(this.favoriteStar);
    await this.checkEqual((await saved()).ok(), true, 'добавление в Favorites принято стендом');
    this.favoriteAdded = true;
  }

  /**
   * Показывает список "Favorites" в левой секции через фильтр дерева мап.
   */
  async showFavorites(): Promise<void> {
    await this.click(this.mapFilterButton);
    await this.click(this.getMapFilterItem(data.favoritesFilter));
    await this.waitFor(this.favoritesList);
  }

  /**
   * Находит индексы строки и столбца ячейки кейса по заголовкам открытой таблицы.
   * @returns Индекс строки и индекс столбца.
   */
  async findCaseCell(): Promise<{ row: number; column: number }> {
    const rowHeaders = this.mapTable.locator('[id^="sheet-map-cell-y-"]');
    const columnHeaders = this.mapTable.locator('[id^="sheet-map-cell-x-"]');
    await this.waitForEditorElement(rowHeaders.first());
    await this.waitForEditorElement(columnHeaders.first());
    const rows = (await rowHeaders.allInnerTexts()).map((text) => text.trim());
    const columns = (await columnHeaders.allInnerTexts()).map((text) => text.trim());
    const row = rows.indexOf(data.map2.rowHeader);
    const column = columns.indexOf(data.map2.columnHeader);
    await this.checkEqual(row >= 0, true, `строка ${data.map2.rowHeader} RPM в таблице`);
    await this.checkEqual(column >= 0, true, `столбец ${data.map2.columnHeader} в таблице`);
    return { row, column };
  }

  /**
   * Меняет значение ячейки: выбор ячейки и поле "Adjust"; правка сохраняется сразу.
   * @param cell Ячейка таблицы мапы.
   */
  async saveCellValue(cell: Locator): Promise<void> {
    let status = 0;
    // Стенд изредка отвечает на сохранение ошибкой 5xx; ввод повторяется один раз только в этом случае.
    for (let attempt = 1; attempt <= data.saveAttempts; attempt += 1) {
      await this.click(cell);
      await this.checkClass(cell, /\bsheet-map-cell-selected\b/);
      const saved = this.startEditorApiWait('POST', `${data.api.mapValue}${this.caseDraftId}/`);
      await this.fill(this.adjustInput, data.map2.adjustInput);
      await this.press(this.adjustInput, 'Enter');
      status = (await saved()).status();
      if (status < 500) break;
    }
    await this.checkEqual(
      status >= 200 && status < 300,
      true,
      `сохранение мапы ${data.map2.name}, HTTP ${status}`,
    );
  }

  /**
   * Открывает "Notes" через "View options": включает чекбокс "Notes", если он выключен, и закрывает меню.
   */
  async openNotes(): Promise<void> {
    await this.click(this.viewOptionsButton);
    await this.waitFor(this.notesOptionLabel);
    if (!(await this.notesOptionInput.isChecked())) await this.click(this.notesOptionLabel);
    await this.checkCheckbox(this.notesOptionInput);
    await this.click(this.viewOptionsButton);
  }

  /**
   * Проверяет, что в редакторе нет плейсхолдера об обращении в поддержку и сохраняется режим
   * редактирования.
   */
  async checkNoSupportPlaceholder(): Promise<void> {
    await this.checkElementCount(this.supportPlaceholder, 0, data.expected.noPlaceholder);
    await this.checkElementCount(this.editStatus, 1, data.expected.noPlaceholder);
  }

  /**
   * Исключает мапу EOM0 из "Favorites", если её добавил этот прогон: закрывает "Manage tiers"
   * и снимает звезду в заголовке открытой мапы.
   */
  async removeFavoriteMap(): Promise<void> {
    if (!this.editor || !this.favoriteAdded) return;
    const close = this.editorPage.locator('.manage-tiers-menu-close span');
    if (await close.isVisible()) {
      await this.click(close);
      await this.waitFor(this.manageTiersTitle, 'hidden');
    }
    if (!(await this.openedMapName.isVisible()))
      await this.selectMap(data.map2.path, data.map2.name);
    await this.checkText(this.openedMapName, formatExactText(data.map2.name));
    // Снятие звезды стенд выполняет запросом DELETE к тому же адресу favorite.
    const saved = this.startEditorApiWait('DELETE', `${data.api.favorite}${this.caseDraftId}/`);
    await this.click(this.favoriteStar);
    await this.checkEqual((await saved()).ok(), true, 'исключение из Favorites принято стендом');
    await this.checkClass(this.favoriteStar, /\bdisabled\b/);
    this.favoriteAdded = false;
  }

  /**
   * Нажимает "Exit" и дожидается закрытия вкладки редактора.
   */
  async closeEditorWithExit(): Promise<void> {
    const editor = this.editor;
    if (!editor || editor.isClosed()) return;
    const closed = editor.waitForEvent('close', { timeout: data.apiTimeoutMs });
    closed.catch(() => undefined);
    await this.clickSlowly(this.exitButton);
    await test.step(`Дождаться закрытия вкладки ECU Editor [id=${this.caseDraftId}]`, () => closed);
    this.editor = undefined;
  }

  /**
   * Удаляет черновую копию кейса: вкладка DRAFT папки Cal ID → 3dot строки → "Delete" → "Delete"
   * в окне "DELETE 1 ITEM".
   */
  async deleteCaseDraft(): Promise<void> {
    const id = await this.findCaseDraftId();
    if (id === undefined) return;
    // Ответ открытия папки — только первая порция списка; наличие копии проверяется по полному списку.
    await this.openFolder('draft');
    const profiles = await this.readProfileList('draft');
    if (profiles.some((profile) => profile.id === id)) {
      const row = this.getProfileRowById(id);
      await this.scrollToProfileRow(row);
      await this.hoverSlowly(row);
      await this.clickSlowly(row.locator('app-context-menu .dropdown-icon'));
      await this.clickSlowly(this.getMenuItem(data.options.delete));
      await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
      const deleted = this.startApiWait('DELETE', data.api.deleteItems);
      await this.clickSlowly(this.getModalButton('app-delete-ecu-item-modal', data.options.delete));
      await this.checkEqual((await deleted()).ok(), true, 'удаление копии принято стендом');
    }
    this.draftId = undefined;
  }

  /**
   * Прокручивает список папки Cal ID, пока строка профиля не появится: список подгружается порциями
   * при прокрутке, и строка за папками и чужими профилями сразу не отрисовывается.
   * @param row Строка профиля.
   */
  async scrollToProfileRow(row: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    await this.waitFor(rows.first());
    await test.step(`Прокрутить список профилей до строки [локатор=${row}]`, () =>
      expect(async () => {
        if ((await row.count()) > 0) return;
        await rows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, data.listScrollPx);
        await expect(row).toHaveCount(1, { timeout: data.listPageTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.waitFor(row);
  }

  /**
   * Выполняет Cleanup: "Favorites", "Exit", удаление копии; ошибка одного шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.removeFavoriteMap(),
      () => this.closeEditorWithExit(),
      () => this.deleteCaseDraft(),
    ]);
  }

  /**
   * Сценарий AA-900673-001: при "ECU Editor" = "Yes" в ECU Editor доступен весь функционал.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkFullEditorAccess({
    editorAccessPage: page,
    expectedResult,
  }: EditorAccessFixtures): Promise<void> {
    const { map1, map2, expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor; 1.1 — режим редактирования.
    await page.openCaseDraftInEditor();
    await page.checkElementCount(page.editStatus, 1, expected.editMode);
    await page.checkElementCount(page.editorReadOnlyButton, 0, expected.editMode);
    await page.checkNoSupportPlaceholder();

    // Шаг 2: мапа "Vehicle Speed Limits".
    await page.selectMap(map1.path, map1.name);
    await page.checkNoSupportPlaceholder();

    // Шаг 3: мапа "Torque to Fuel Qty (EOM0)"; 3.1 — открыта выбранная мапа.
    await page.selectMap(map2.path, map2.name);
    await page.checkText(page.openedMapName, formatExactText(map2.name), expected.mapOpened);
    const { row, column } = await page.findCaseCell();
    const cell = page.getCell(row, column);
    await page.checkVisibility(cell, expected.mapOpened);
    await page.checkNoSupportPlaceholder();

    // Шаг 4: добавить мапу в "Favorites"; 4.1 — мапа в "Favorites".
    await page.addOpenedMapToFavorites();
    await page.showFavorites();
    await page.checkVisibility(page.getFavoriteMap(map2.name), expected.favorites);
    await page.checkNoSupportPlaceholder();

    // Шаг 5: ячейка 600 RPM / столбец 11 = 15.0; 5.1 — новое значение.
    const original = (await cell.innerText()).trim();
    // Без этой проверки 5.1 прошла бы и без сохранения, если ячейка уже содержала 15.0.
    await page.checkEqual(original === map2.value, false, `исходное значение ячейки ${original}`);
    await page.saveCellValue(cell);
    await page.checkText(cell, formatExactText(map2.value), expected.cellValue);
    await page.checkNoSupportPlaceholder();

    // Шаг 6: "Notes"; 6.1 — панель "Notes" открыта.
    await page.openNotes();
    await page.checkVisibility(page.notesPanel, expected.notes);
    await page.checkText(page.notesPanel.locator('.panel-header'), data.notesTitle, expected.notes);
    await page.checkNoSupportPlaceholder();

    // Шаг 7: кнопка с именем профиля в шапке.
    await page.click(page.profileMenuButton);
    await page.waitFor(page.getProfileMenuItem(data.manageTiersOption));
    await page.checkNoSupportPlaceholder();

    // Шаг 8: "Manage tiers"; 8.1 — экран "Manage tiers"; 8.2 — нет плейсхолдера поддержки.
    await page.click(page.getProfileMenuItem(data.manageTiersOption));
    await page.checkText(page.manageTiersTitle, data.manageTiersTitle, expected.manageTiers);
    await page.checkElementCount(page.supportPlaceholder, 0, expectedResult);
  }
}
