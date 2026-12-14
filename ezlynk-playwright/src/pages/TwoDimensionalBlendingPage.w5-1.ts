import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { TWO_DIMENSIONAL_BLENDING as data } from '../testdata/twoDimensionalBlending.w5.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type BlendingFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalBlendingFixtures.w5.js').test>[2]
>[0];

type MapSaveBody = { x?: { data?: number[] } };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", блоки
 * "Adjust", "Smoothing" и "Blending" панели таблицы; подготовка и уборка кейса AA-900718-001.
 * Только UI: строки списков ищутся прокруткой с догрузкой порций, черновик этого прогона
 * удаляется по id через 3dot вкладки INFO.
 */
export class TwoDimensionalBlendingPage extends EcuProfileBinaryDownloadPage {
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
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active #adjustInput');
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
   * Выполняет Cleanup: "Exit" в ECU Editor и удаление черновой копии этого прогона; ошибка одного
   * шага не пропускает следующий.
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.closeEditorWithExit(), () => this.deleteCaseDraft()]);
  }

  /**
   * Находит активную панель таблицы (видна, когда выбраны ячейки).
   * @returns Локатор панели.
   */
  get sheetPanel(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active');
  }

  /**
   * Находит блок "Adjust" активной панели.
   * @returns Локатор блока.
   */
  get adjustMenu(): Locator {
    return this.sheetPanel.locator('.sheet-panel-adjust-menu');
  }

  /**
   * Находит блок "Smoothing" активной панели.
   * @returns Локатор блока.
   */
  get smoothingMenu(): Locator {
    return this.sheetPanel.locator('.sheet-panel-smoothing-menu');
  }

  /**
   * Находит блок "Blending" активной панели.
   * @returns Локатор блока.
   */
  get blendingMenu(): Locator {
    return this.sheetPanel.locator('.sheet-panel-blending-menu');
  }

  /**
   * Находит выбранные ячейки таблицы мапы.
   * @returns Локатор выбранных ячеек.
   */
  get selectedCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
  }

  /**
   * Находит кнопку типа в блоке "Blending".
   * @param type Название типа ("None", "Linear", "Quadratic").
   * @returns Локатор кнопки.
   */
  getBlendingButton(type: string): Locator {
    return this.blendingMenu
      .locator(':scope > .btn-group > button')
      .filter({ hasText: formatExactText(type) });
  }

  /**
   * Находит ячейку единственной строки таблицы мапы с 2D-графиком.
   * @param index Индекс ячейки с 0.
   * @returns Локатор ячейки.
   */
  getMapCell(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-0-${index}`);
  }

  /**
   * Читает отображаемые значения ячеек таблицы.
   * @param indexes Индексы ячеек.
   * @returns Тексты ячеек по порядку.
   */
  async readCellValues(indexes: number[]): Promise<string[]> {
    const values: string[] = [];
    for (const index of indexes)
      values.push(
        await test.step(`Прочитать значение ячейки [ячейка=${index}]`, async () =>
          (await this.getMapCell(index).innerText({ timeout: data.editorTimeoutMs })).trim()),
      );
    return values;
  }

  /**
   * Выбирает диапазон ячеек протяжкой мыши от первой до последней.
   * @param first Индекс первой ячейки.
   * @param last Индекс последней ячейки.
   */
  async selectCellRange(first: number, last: number): Promise<void> {
    // Только что открытый редактор обрабатывает мышь с задержкой; повтор протяжки выбирает тот же диапазон.
    await test.step(`Выбрать ячейки протяжкой мыши [от=${first}, до=${last}]`, () =>
      expect(async () => {
        await this.getMapCell(first).hover();
        await this.editorPage.mouse.down();
        await this.getMapCell(last).hover();
        await this.editorPage.mouse.up();
        await expect(this.selectedCells).toHaveCount(last - first + 1, {
          timeout: data.selectionTimeoutMs,
        });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Нажимает кнопку типа "Blending"; для типов со смешиванием дожидается сохранения мапы.
   * @param type Название типа.
   * @returns Ответ стенда на сохранение мапы либо undefined для "None" (без смешивания).
   */
  async applyBlendingButton(type: string): Promise<Response | undefined> {
    if (type === data.noBlendingType) {
      await this.clickSlowly(this.getBlendingButton(type));
      return undefined;
    }
    const saved = this.startEditorApiWait('POST', `${data.api.mapValue}${this.caseDraftId}/`);
    await this.clickSlowly(this.getBlendingButton(type));
    return saved();
  }

  /**
   * Вводит значение ячейки в поле "Adjust" и подтверждает его клавишей Enter.
   * @param value Новое значение ячейки.
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitBlendingValue(value: string): Promise<Response> {
    const saved = this.startEditorApiWait('POST', `${data.api.mapValue}${this.caseDraftId}/`);
    await this.fill(this.adjustInput, `${data.adjustPrefix}${value}`);
    await this.press(this.adjustInput, 'Enter');
    return saved();
  }

  /**
   * Проверяет соседние ячейки после смешивания: при типе со смешиванием хотя бы одна изменилась,
   * при "None" все прежние.
   * @param type Применённый тип "Blending".
   * @param before Значения соседних ячеек до применения.
   * @param expectedResult Пункт Expected results.
   */
  async checkNeighbourCells(type: string, before: string[], expectedResult: string): Promise<void> {
    const blended = type !== data.noBlendingType;
    await this.verify(
      `Проверить соседние ячейки после Blending [тип=${type}, было=${before.join('/')}, изменение=${blended}]`,
      async () => {
        const now: string[] = [];
        for (const index of data.neighbourCells)
          now.push((await this.getMapCell(index).innerText()).trim());
        const changed = now.some((value, position) => value !== before[position]);
        expect(changed, `соседние ячейки ${now.join('/')}`).toBe(blended);
      },
      expectedResult,
    );
  }

  /**
   * Проверяет, что стенд сохранил мапу и в ней значение ячейки 1 равно введённому.
   * @param response Ответ стенда на сохранение мапы.
   * @param value Введённое значение ячейки 1.
   * @param expectedResult Пункт Expected results.
   */
  async checkSavedValue(response: Response, value: string, expectedResult: string): Promise<void> {
    await this.checkEqual(response.ok(), true, `сохранение мапы ${data.map.name}`, expectedResult);
    const body = response.request().postDataJSON() as MapSaveBody;
    const saved = Math.round(body.x?.data?.at(data.singleCell) ?? Number.NaN);
    await this.checkEqual(saved, Number(value), 'сохранённое значение ячейки 1', expectedResult);
  }

  /**
   * Сценарий AA-900718-001: блок "Blending" скрыт при выборе нескольких ячеек; при выборе одной
   * ячейки все типы "Blending" применяются кнопкой и клавишей Enter.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkBlendingApplied({
    blendingPage: page,
    expectedResult,
  }: BlendingFixtures): Promise<void> {
    const { cells, singleCell, neighbourCells, blendingTypes, expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor (вкладка редактора).
    await page.openCaseDraftInEditor();
    await page.checkElementCount(page.editStatus, 1);

    // Шаг 2: выбрать мапу с 2D-графиком в левой секции.
    await page.selectMap(data.map.path, data.map.name);
    await page.checkText(page.openedMapName, formatExactText(data.map.name));
    await page.waitForEditorElement(page.getMapCell(cells.at(-1) ?? 0));

    // Шаг 3: выделить ячейки 1–5; 3.1 — 5 ячеек, "Blending" скрыт, "Adjust" и "Smoothing" видны.
    await page.selectCellRange(cells.at(0) ?? 0, cells.at(-1) ?? 0);
    await page.checkElementCount(page.selectedCells, cells.length, expected.multiSelect);
    for (const index of cells)
      await page.checkClass(page.getMapCell(index), data.selectedClass, expected.multiSelect);
    await page.checkClass(page.blendingMenu, data.hiddenClass, expected.multiSelect);
    await page.checkElementCount(
      page.blendingMenu.filter({ visible: true }),
      0,
      expected.multiSelect,
    );
    await page.checkVisibility([page.adjustMenu, page.smoothingMenu], expected.multiSelect);

    // Перед шагом 4: исходные значения ячеек 1–5.
    const initial = await page.readCellValues(cells);

    // Шаг 4: выделить одну ячейку 1 и применить каждый тип "Blending" кнопкой.
    await page.clickSlowly(page.getMapCell(singleCell));
    await page.checkElementCount(page.selectedCells, 1);
    await page.checkVisibility(page.blendingMenu);
    let before = initial.slice(1);
    for (const type of blendingTypes) {
      const response = await page.applyBlendingButton(type);
      // 4.1 — тип активен; смешивание сохранено стендом и изменило соседние ячейки ("None" — нет).
      await page.checkClass(page.getBlendingButton(type), data.activeClass, expected.button);
      if (response)
        await page.checkEqual(response.ok(), true, `сохранение мапы ${type}`, expected.button);
      await page.checkText(
        page.getMapCell(singleCell),
        formatExactText(initial.at(0) ?? ''),
        expected.button,
      );
      await page.checkNeighbourCells(type, before, expected.button);
      before = await page.readCellValues(neighbourCells);
    }

    // Шаг 5: применить каждый тип "Blending" клавишей Enter (значение ячейки 1 в "Adjust").
    for (const type of blendingTypes) {
      await page.applyBlendingButton(type);
      const value = data.enterValues[type] ?? '';
      before = await page.readCellValues(neighbourCells);
      const response = await page.submitBlendingValue(value);
      // 5.1 — значение сохранено и показано в ячейке 1, соседние ячейки смешаны по типу.
      await page.checkSavedValue(response, value, expected.enter);
      await page.checkText(page.getMapCell(singleCell), formatExactText(value), expected.enter);
      await page.checkClass(page.getBlendingButton(type), data.activeClass, expected.enter);
      await page.checkNeighbourCells(type, before, expected.enter);
    }
    await page.checkClass(
      page.getBlendingButton(blendingTypes.at(-1) ?? ''),
      data.activeClass,
      expectedResult,
    );
  }
}
