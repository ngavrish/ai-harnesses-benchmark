import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { MAP_COPY_PASTE_OTHER_MAP as data } from '../testdata/mapCopyPasteOtherMap.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type CopyPasteFixtures = Parameters<
  Parameters<typeof import('../testdata/mapCopyPasteOtherMapFixtures.w5.js').test>[2]
>[0];

type MapSaveBody = { x?: { data?: number[] } };

/** Ячейка диапазона мапы: индексы строки и столбца и отображаемое значение. */
type RangeCell = { row: number; column: number; value: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Считает размеры диапазона ячеек: число разных строк и столбцов.
 * @param cells Индексы ячеек диапазона.
 * @returns Размер в виде "строки×столбцы".
 */
function formatRangeSize(cells: Array<{ row: number; column: number }>): string {
  const rows = new Set(cells.map((cell) => cell.row)).size;
  const columns = new Set(cells.map((cell) => cell.column)).size;
  return `${rows}×${columns}`;
}

/**
 * ECU Editor чернового профиля: копирование диапазона ячеек мапы A "Torque axis Tq to Fuel Qty (EOM0)"
 * клавишами Ctrl+C и вставка в мапу B "Torque axis Tq to Fuel Qty (EOM1)" клавишами Ctrl+V;
 * подготовка и уборка кейса AA-900735-001. Только UI: строки списков ищутся прокруткой с догрузкой
 * порций, черновик этого прогона удаляется по id через 3dot вкладки INFO.
 */
export class MapCopyPasteOtherMapPage extends EcuProfileBinaryDownloadPage {
  /** Вкладка ECU Editor, открытая пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор черновой копии этого прогона (из адреса редактора после "Create"). */
  private draftId: number | undefined;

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
   * Находит кнопку "Exit" редактора.
   * @returns Локатор кнопки выхода.
   */
  get exitButton(): Locator {
    return this.editorPage.locator('.ecu-editor-exit-menu__button');
  }

  /**
   * Находит отрисованные строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит выбранные ячейки таблицы открытой мапы.
   * @returns Локатор выбранных ячеек.
   */
  get selectedCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
  }

  /**
   * Находит ячейку таблицы открытой мапы.
   * @param row Индекс строки с 0.
   * @param column Индекс столбца с 0.
   * @returns Локатор ячейки.
   */
  getCell(row: number, column: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-${row}-${column}`);
  }

  /**
   * Находит строку профиля в таблице текущей папки по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="${data.profileRowIdPrefix}${id}"]`);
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
   * @param target Вкладка, на которой уходит запрос.
   * @param method HTTP-метод запроса.
   * @param path Точный путь, начало пути (prefix=true) или шаблон пути.
   * @param prefix Сравнивать строковый путь как начало пути.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    target: Page,
    method: string,
    path: string | RegExp,
    prefix = false,
  ): () => Promise<Response> {
    const pending = target.waitForResponse(
      (response) => {
        const { pathname } = new URL(response.url());
        if (response.request().method() !== method) return false;
        if (typeof path !== 'string') return path.test(pathname);
        return prefix ? pathname.startsWith(path) : pathname === path;
      },
      { timeout: data.editorTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться ответа стенда [метод=${method}, путь=${path}]`, () => pending);
  }

  /**
   * Ставит ожидание ответа редактора на запрос, который он отправит после действия пользователя.
   * @param method HTTP-метод.
   * @param prefix Начало пути запроса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startEditorApiWait(method: string, prefix: string): () => Promise<Response> {
    return this.startAppResponseWait(this.editorPage, method, prefix, true);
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
      const listed = this.startAppResponseWait(this.page, 'GET', data.api.listPortion);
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
   * Выполняет вход техником A. Если стенд потерял клик "Access now" и оставил выбор портала,
   * выбирает портал TECHNICIAN ещё раз; если стенд под нагрузкой не отдал страницу за тайм-аут,
   * повторяет вход один раз (до входа на стенде ничего не меняется).
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (this.page.url().includes(data.routes.onboarding)) {
        await this.click(this.page.getByText(data.accessNow, { exact: true }).first());
        await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, () =>
          this.page.waitForURL(
            (url) =>
              url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
            { timeout: data.editorTimeoutMs, waitUntil: 'commit' },
          ));
        return;
      }
      if (!(error instanceof Error) || error.name !== data.timeoutErrorName) throw error;
      await test.step(`Выполнить вход повторно после тайм-аута [ошибка=${error.message.split('\n')[0]}]`, () =>
        super.logIn());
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
   * Создаёт черновую копию источника в ECU Editor: "READ-ONLY MODE" → "PROFILE NAME" → "Create".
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
    const created = this.startAppResponseWait(this.page, 'POST', data.api.copyProfile);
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
   * Выполняет Preconditions: вход техником A, черновая копия кейса, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.createCaseDraft();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Открывает черновую копию в ECU Editor: вкладка DRAFT папки Cal ID → 3dot своей строки →
   * "Open in Editor"; редактор открывается в новой вкладке браузера.
   */
  async openCaseDraftInEditor(): Promise<void> {
    const row = this.getProfileRowById(this.caseDraftId);
    await this.openFolderAtRow('draft', row);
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
   * Нажимает "Exit" и дожидается закрытия вкладки редактора.
   */
  async closeEditorWithExit(): Promise<void> {
    const editor = this.editor;
    if (!editor || editor.isClosed()) return;
    const closed = editor.waitForEvent('close', { timeout: data.editorTimeoutMs });
    closed.catch(() => undefined);
    await this.clickSlowly(this.exitButton);
    await test.step(`Дождаться закрытия вкладки ECU Editor [id=${this.caseDraftId}]`, () => closed);
    this.editor = undefined;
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
      const deleted = this.startAppResponseWait(this.page, 'DELETE', data.api.deleteItems);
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
   * Выполняет Cleanup: "Exit" в ECU Editor и удаление черновой копии этого прогона (вместе с ней
   * уходят вставленные в мапу B значения); ошибка одного шага не пропускает следующий.
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.closeEditorWithExit(), () => this.deleteCaseDraft()]);
  }

  /**
   * Открывает мапу в дереве "ECM MAPS" и дожидается первой ячейки её таблицы.
   * @param map Путь мапы в дереве и её имя.
   * @param map.name Имя мапы в заголовке.
   * @param map.path Имена узлов от корня до мапы.
   */
  async openMap(map: { name: string; path: string[] }): Promise<void> {
    await this.selectMap(map.path, map.name);
    await this.checkText(this.openedMapName, formatExactText(map.name));
    await this.waitForEditorElement(this.getCell(data.rows[0] ?? 0, data.columns[0] ?? 0));
  }

  /**
   * Читает ячейки диапазона кейса (первые две строки × первые два столбца), которые есть в таблице
   * открытой мапы.
   * @returns Ячейки диапазона по строкам с их значениями.
   */
  async readRangeCells(): Promise<RangeCell[]> {
    const cells: RangeCell[] = [];
    for (const row of data.rows)
      for (const column of data.columns) {
        const cell = this.getCell(row, column);
        if ((await cell.count()) === 0) continue;
        const value =
          await test.step(`Прочитать значение ячейки [строка=${row}, столбец=${column}]`, async () =>
            (await cell.innerText({ timeout: data.editorTimeoutMs })).trim());
        cells.push({ row, column, value });
      }
    return cells;
  }

  /**
   * Выделяет диапазон протяжкой мыши от первой до последней ячейки.
   * @param cells Ячейки диапазона по строкам.
   */
  async selectRange(cells: RangeCell[]): Promise<void> {
    const first = cells.at(0);
    const last = cells.at(-1);
    if (!first || !last) throw new Error('Диапазон кейса пуст');
    const from = this.getCell(first.row, first.column);
    const to = this.getCell(last.row, last.column);
    // Только что открытая мапа обрабатывает мышь с задержкой; повтор протяжки выбирает тот же диапазон.
    await test.step(`Выбрать ячейки протяжкой мыши [от=${from}, до=${to}]`, () =>
      expect(async () => {
        await from.hover();
        await this.editorPage.mouse.down();
        await to.hover();
        await this.editorPage.mouse.up();
        await expect(this.selectedCells).toHaveCount(cells.length, {
          timeout: data.selectionTimeoutMs,
        });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает размеры выделенного диапазона по id выделенных ячеек.
   * @returns Размер в виде "строки×столбцы".
   */
  async readSelectionSize(): Promise<string> {
    const ids =
      await test.step(`Прочитать id выделенных ячеек [локатор=${this.selectedCells}]`, () =>
        this.selectedCells.evaluateAll((cells) => cells.map((cell) => cell.id)));
    return formatRangeSize(
      ids.map((id) => {
        const match = data.cellIdPattern.exec(id);
        return { row: Number(match?.[1]), column: Number(match?.[2]) };
      }),
    );
  }

  /**
   * Вставляет скопированный диапазон в выделенные ячейки клавишами Ctrl+V.
   * @param cell Ячейка выделенного диапазона, в которой нажимаются клавиши.
   * @returns Ответ стенда на сохранение мапы, которое отправил редактор.
   */
  async applyPasteKeys(cell: Locator): Promise<Response> {
    const saved = this.startEditorApiWait('POST', `${data.api.mapValue}${this.caseDraftId}/`);
    await this.press(cell, data.pasteKey);
    return saved();
  }

  /**
   * Сценарий AA-900735-001: диапазон мапы A, скопированный Ctrl+C, вставляется Ctrl+V в мапу B
   * в диапазон того же размера с теми же значениями.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyPastedToOtherMap({
    copyPastePage: page,
    expectedResult,
  }: CopyPasteFixtures): Promise<void> {
    const { expected } = data;

    // Перед шагом 2: значения целевого диапазона мапы B (их возвращает удаление черновика в Cleanup).
    await page.openCaseDraftInEditor();
    await page.checkElementCount(page.editStatus, 1);
    await page.openMap(data.targetMap);
    await page.readRangeCells();

    // Шаг 1: открыть мапу A; перед шагом 2 — значения исходного диапазона.
    await page.openMap(data.sourceMap);
    const source = await page.readRangeCells();
    const sourceSize = formatRangeSize(source);

    // Шаг 2: выделить диапазон мапы A и скопировать Ctrl+C.
    await page.selectRange(source);
    await page.checkEqual(await page.readSelectionSize(), sourceSize, 'выделенный диапазон мапы A');
    const sourceLast = source.at(-1) ?? { row: 0, column: 0 };
    await page.press(page.getCell(sourceLast.row, sourceLast.column), data.copyKey);

    // Шаг 3: открыть мапу B.
    await page.openMap(data.targetMap);
    const target = await page.readRangeCells();

    // Шаг 4: выделить тот же диапазон мапы B и вставить Ctrl+V; 4.1 — размеры совпадают.
    await page.selectRange(target);
    const targetLast = target.at(-1) ?? { row: 0, column: 0 };
    const response = await page.applyPasteKeys(page.getCell(targetLast.row, targetLast.column));
    await page.checkElementCount(page.selectedCells, source.length, expected.size);
    await page.checkEqual(
      await page.readSelectionSize(),
      sourceSize,
      'размер целевого диапазона',
      expected.size,
    );

    // Шаг 5: 5.1 — каждая ячейка назначения равна значению той же позиции мапы A.
    await page.checkEqual(
      response.ok(),
      true,
      `сохранение мапы ${data.targetMap.name}`,
      expected.values,
    );
    for (const cell of source)
      await page.checkText(
        page.getCell(cell.row, cell.column),
        formatExactText(cell.value),
        expected.values,
      );
    const body = response.request().postDataJSON() as MapSaveBody;
    const saved = source.map((cell) => Math.round(body.x?.data?.at(cell.column) ?? Number.NaN));
    await page.checkEqual(
      saved.join('/'),
      source.map((cell) => Math.round(Number(cell.value))).join('/'),
      'сохранённые значения диапазона мапы B',
      expectedResult,
    );
  }
}
