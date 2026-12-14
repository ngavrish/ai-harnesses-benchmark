import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { THREE_DIMENSIONAL_BLENDING as data } from '../testdata/threeDimensionalBlending.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type BlendingFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalBlendingFixtures.w7.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/** Окно редактора с построителем 3D-графика и буфером распознавания нажатий. */
type PlotWindow = {
  Plot?: { createPlot?: unknown };
  pickBuffer?: { width: number; height: number; pixels: Uint8Array };
};

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatEscapedText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatEscapedText(text)}\\s*$`);
}

/**
 * Формирует регулярное выражение любого непустого текста, кроме указанного: значение ячейки изменилось.
 * @param text Прежний текст.
 * @returns Регулярное выражение «другой непустой текст».
 */
function formatOtherText(text: string): RegExp {
  return new RegExp(`^(?!\\s*${formatEscapedText(text)}\\s*$)\\s*\\S`);
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", применение каждого типа
 * "Blending" кнопкой типа и клавишей Enter с отменой последнего действия; подготовка и уборка кейса
 * AA-900730-001. Только UI: строки списков ищутся прокруткой с догрузкой порций, черновик этого прогона
 * создаётся через "READ-ONLY MODE" → "Create" и удаляется по id через 3dot вкладки INFO.
 */
export class ThreeDimensionalBlendingPage extends EcuProfileBinaryDownloadPage {
  /** Вкладка ECU Editor, открытая пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор черновой копии этого прогона (из адреса редактора после "Create"). */
  private draftId: number | undefined;

  /** Кнопка "Create" окна "Create editable copy" нажата этим прогоном. */
  private copyRequested = false;

  /**
   * Возвращает имя черновой копии этого прогона (подклассы других кейсов задают своё).
   * @returns Имя профиля с меткой прогона.
   */
  protected get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
  }

  /**
   * Возвращает вкладку ECU Editor, если она открыта этим прогоном.
   * @returns Браузерная страница редактора либо undefined.
   */
  get editorPageIfOpen(): Page | undefined {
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
   * Находит имя профиля в шапке ECU Editor.
   * @returns Локатор имени профиля.
   */
  get editorProfileName(): Locator {
    return this.editorPage.locator('.ecu-editor-navbar-menu span.ecu-profile-name');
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
   * Находит canvas 3D-графика открытой мапы.
   * @returns Локатор canvas.
   */
  get plotCanvas(): Locator {
    return this.editorPage.locator(`canvas[id="${data.plotCanvasId}"]`);
  }

  /**
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active #adjustInput');
  }

  /**
   * Находит блок "Blending" активной панели таблицы.
   * @returns Локатор блока.
   */
  get blendingMenu(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active .sheet-panel-blending-menu');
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
   * Находит ячейку таблицы значений, соответствующую точке 3D-графика.
   * @param point Точка мапы.
   * @returns Локатор ячейки.
   */
  getPointCell(point: MapPoint): Locator {
    return this.editorPage.locator(`#sheet-map-cell-${point.y}-${point.x}`);
  }

  /**
   * Находит заголовок столбца таблицы (ось X).
   * @param index Индекс столбца.
   * @returns Локатор заголовка.
   */
  getColumnHeader(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-x-${index}`);
  }

  /**
   * Находит заголовок строки таблицы (ось Y).
   * @param index Индекс строки.
   * @returns Локатор заголовка.
   */
  getRowHeader(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-y-${index}`);
  }

  /**
   * Находит кнопку типа в блоке "Blending".
   * @param type Название типа ("None", "Linear", "Quadratic").
   * @returns Локатор кнопки.
   */
  getBlendingButton(type: string): Locator {
    return this.blendingMenu.locator('button', { hasText: formatExactText(type) });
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
   * Начинает ожидание ответа стенда на сохранение мапы черновика, которое редактор отправит после
   * действия пользователя.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startMapSaveWait(): () => Promise<Response> {
    return this.startAppResponseWait(
      this.editorPage,
      'POST',
      `${data.api.mapValue}${this.caseDraftId}/`,
      true,
    );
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
   * выбирает портал TECHNICIAN ещё раз; если открытие формы входа прервал переход стенда на
   * /account/login или сетевой сбой (net::ERR_*), вход повторяется.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (error instanceof Error && error.message.includes('net::ERR_')) {
        await super.logIn();
        return;
      }
      if (this.page.url().includes(data.routes.onboarding)) {
        await this.click(this.page.getByText('Access now', { exact: true }).first());
        await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, () =>
          this.page.waitForURL(
            (url) =>
              url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
            { timeout: data.editorTimeoutMs, waitUntil: 'commit' },
          ));
        return;
      }
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
      await super.logIn();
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
    await this.fill(this.editableCopyNameInput, this.caseCopyName);
    await this.checkValue(this.editableCopyNameInput, this.caseCopyName);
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
   * "Open in Editor"; редактор открывается в новой вкладке браузера. Стенд иногда не догружает скрипты
   * вкладки редактора (AngularJS не запускается): тогда вкладка перезагружается.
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
    const path = `${data.routes.editor}${this.caseDraftId}`;
    await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
      editor.waitForURL((url) => url.pathname === path, { timeout: data.editorTimeoutMs }));
    const treeRoot = this.mapRoot.locator('.nav-menu-header-container');
    try {
      await this.waitForEditorElement(treeRoot);
    } catch {
      await test.step(`Открыть заново вкладку ECU Editor [путь=${path}]`, () =>
        editor.reload({ waitUntil: 'load', timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(treeRoot);
    }
  }

  /**
   * Начинает запись буфера распознавания нажатий 3D-графика: график рисуется на canvas (WebGL), и его
   * готовность к нажатиям недоступна из DOM. Редактор после каждой перерисовки читает этот буфер
   * (у пикселя точки цвет = номера её столбца и строки) — запоминается ссылка на него. Поведение
   * графика не меняется.
   */
  async startPickBufferRecording(): Promise<void> {
    await test.step(`Дождаться построителя 3D-графика [canvas=${data.plotCanvasId}]`, () =>
      this.editorPage.waitForFunction(
        () => typeof (window as PlotWindow).Plot?.createPlot === 'function',
        undefined,
        { timeout: data.plotTimeoutMs },
      ));
    await test.step(`Установить запись буфера распознавания 3D-графика [canvas=${data.plotCanvasId}]`, () =>
      this.editorPage.evaluate((canvasId) => {
        const target = window as PlotWindow;
        for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
          const proto = context.prototype as WebGLRenderingContext;
          const readPixels = proto.readPixels;
          proto.readPixels = function (
            this: WebGLRenderingContext,
            x: number,
            y: number,
            width: number,
            height: number,
            format: number,
            type: number,
            pixels: ArrayBufferView | null,
          ) {
            readPixels.call(this, x, y, width, height, format, type, pixels);
            const canvas = this.canvas as HTMLCanvasElement;
            if (
              canvas.id === canvasId &&
              x === 0 &&
              y === 0 &&
              width === this.drawingBufferWidth &&
              height === this.drawingBufferHeight &&
              pixels instanceof Uint8Array
            )
              target.pickBuffer = { width, height, pixels };
          } as WebGLRenderingContext['readPixels'];
        }
      }, data.plotCanvasId));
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
   * Выбирает 3D-мапу кейса в левой секции по пути в дереве "ECM MAPS" и дожидается её 3D-графика.
   */
  async selectThreeDimensionalMap(): Promise<void> {
    const { map } = data;
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    for (let depth = 1; depth < map.path.length; depth += 1) {
      const node = this.getTreeNode(map.path.slice(0, depth));
      await this.expandTreeNode(
        node.locator(':scope > .menu-item-name'),
        node.locator('[id$="_groups"]').first(),
      );
    }
    const header = this.openedMapName.filter({ hasText: formatExactText(map.name) });
    const title = this.getTreeNode(map.path).locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${map.name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.treeNodeTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeNodeTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.plotCanvas);
  }

  /**
   * Считает точки, которые 3D-график распознаёт при нажатии (разные цвета точек в буфере распознавания).
   * @returns Число точек.
   */
  async countPickablePoints(): Promise<number> {
    return this.editorPage.evaluate((alpha) => {
      const buffer = (window as PlotWindow).pickBuffer;
      if (!buffer) return 0;
      const keys = new Set<number>();
      for (let index = 0; index < buffer.pixels.length; index += 4)
        if (buffer.pixels[index + 3] === alpha)
          keys.add(((buffer.pixels[index] ?? 0) << 8) | (buffer.pixels[index + 1] ?? 0));
      return keys.size;
    }, data.pickPointAlpha);
  }

  /**
   * Дожидается, пока 3D-график будет распознавать каждую точку мапы, а редактор догрузит данные:
   * нажатие в свежеоткрытом редакторе обрабатывается с опозданием.
   */
  async waitForPickablePoints(): Promise<void> {
    const countPoints = this.countPickablePoints.bind(this);
    await test.step(`Дождаться распознавания точек 3D-графика [точек=${data.map.pointsCount}]`, () =>
      expect.poll(countPoints, { timeout: data.plotTimeoutMs }).toBe(data.map.pointsCount));
    const path = new URL(this.editorPage.url()).pathname;
    await test.step(`Дождаться окончания загрузки ECU Editor [путь=${path}]`, () =>
      this.editorPage.waitForLoadState('networkidle', { timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает ячейки таблицы протяжкой мыши: нажатие на первой, проход по следующим, отпускание на
   * последней; повторяет, пока все ячейки не выделены (редактор обрабатывает мышь с задержкой).
   * @param points Точки мапы (ячейки) по порядку.
   */
  async selectMapCellRange(points: MapPoint[]): Promise<void> {
    const cells = points.map((point) => this.getPointCell(point));
    const selected = this.editorPage.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
    const keys = points.map((point) => `${point.y}-${point.x}`).join(',');
    await test.step(`Выбрать ячейки таблицы протяжкой мыши [ячейки=${keys}]`, () =>
      expect(async () => {
        const [first, ...rest] = cells;
        await first?.hover();
        await this.editorPage.mouse.down();
        for (const cell of rest) await cell.hover();
        await this.editorPage.mouse.up();
        await expect(selected).toHaveCount(cells.length, { timeout: data.selectionTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает одну ячейку таблицы значений мапы.
   * @param point Точка мапы.
   */
  async selectMapCell(point: MapPoint): Promise<void> {
    await this.clickSlowly(this.getPointCell(point));
  }

  /**
   * Нажимает кнопку типа в блоке "Blending"; если тип перестраивает соседние ячейки — дожидается ответа
   * стенда на сохранение мапы.
   * @param type Название типа.
   * @param saves Нажатие сохраняет мапу на стенде.
   * @returns Ответ стенда на сохранение или null, если нажатие ничего не сохраняет.
   */
  async applyBlendingButton(type: string, saves: boolean): Promise<Response | null> {
    const saved = saves ? this.startMapSaveWait() : null;
    await this.clickSlowly(this.getBlendingButton(type));
    return saved ? saved() : null;
  }

  /**
   * Вводит значение выделенной ячейки в поле "Adjust", нажимает Enter и дожидается ответа стенда на
   * сохранение мапы.
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitAdjustValue(value: string): Promise<Response> {
    const saved = this.startMapSaveWait();
    await this.fill(this.adjustInput, `${data.adjustPrefix}${value}`);
    await this.press(this.adjustInput, 'Enter');
    return saved();
  }

  /**
   * Отменяет последнее действие клавишами Ctrl+Z в поле "Adjust" (кнопки отмены в ECU Editor нет) и
   * дожидается ответа стенда на сохранение мапы: отмена тоже сохраняется.
   * @returns Ответ стенда на сохранение.
   */
  async restoreByUndo(): Promise<Response> {
    const saved = this.startMapSaveWait();
    await this.press(this.adjustInput, data.undoKeys);
    return saved();
  }

  /**
   * Читает значения ячеек таблицы.
   * @param cells Ячейки таблицы.
   * @returns Тексты ячеек без пробелов вокруг.
   */
  async readCellTexts(cells: Locator[]): Promise<string[]> {
    return test.step(`Прочитать значения ячеек таблицы [ячеек=${cells.length}]`, async () => {
      const texts: string[] = [];
      for (const cell of cells) texts.push(((await cell.textContent()) ?? '').trim());
      return texts;
    });
  }

  /**
   * Проверяет, что ячейки показывают записанные значения.
   * @param cells Ячейки таблицы.
   * @param texts Записанные значения (в том же порядке).
   */
  async checkCellTexts(cells: Locator[], texts: string[]): Promise<void> {
    for (const [index, cell] of cells.entries())
      await this.checkText(cell, formatExactText(texts.at(index) ?? ''));
  }

  /**
   * Запоминает вкладку ECU Editor, которую открыл пользователь (например, редактор другого своего
   * профиля): локаторы редактора и "Exit" работают с ней.
   * @param editor Вкладка ECU Editor.
   */
  protected attachEditor(editor: Page): void {
    this.editor = editor;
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
    await test.step(`Дождаться закрытия вкладки ECU Editor [id=${this.draftId}]`, () => closed);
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
    const rows = this.getProfileRowsByName(this.caseCopyName);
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
   * Выполняет Cleanup: "Exit" в ECU Editor (если не сработал — вкладка закрывается) и удаление черновой
   * копии этого прогона; ошибка одного шага не пропускает следующий.
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeEditorWithExit(),
      async () => {
        if (this.editor && !this.editor.isClosed()) await this.editor.close();
        this.editor = undefined;
      },
      () => this.deleteCaseDraft(),
    ]);
  }

  /**
   * Сценарий AA-900730-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, выделяются
   * ячейки строки 600 RPM в столбцах 11–74, затем каждый тип "Blending" применяется кнопкой и клавишей
   * Enter к ячейке 600/37 из выделения; перед каждым применением значения ячеек 11/37/74 сверяются с
   * записанными, после — сравниваются с ними и возвращаются отменой последнего действия.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkBlendingApplied({
    blendingPage: page,
    expectedResult,
  }: BlendingFixtures): Promise<void> {
    const { row, columns, blendColumn, expected, map } = data;
    const labels = columns.map((column) => `${row.label}/${column.label}`).join(', ');
    const points = columns.map((column) => ({ x: column.x, y: row.y }));
    const blendPoint = { x: blendColumn, y: row.y };
    const blendIndex = columns.findIndex((column) => column.x === blendColumn);

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openCaseDraftInEditor();
    const cells = points.map((point) => page.getPointCell(point));
    const blendCell = page.getPointCell(blendPoint);
    const neighbours = cells
      .map((cell, index) => ({ cell, index }))
      .filter(({ index }) => index !== blendIndex);
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startPickBufferRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; записать значения ячеек 11 / 37 / 74.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkText(page.getRowHeader(row.y), formatExactText(row.label));
    for (const column of columns)
      await page.checkText(page.getColumnHeader(column.x), formatExactText(column.label));
    const recorded = await page.readCellTexts(cells);
    const blendRecorded = recorded.at(blendIndex) ?? '';

    // Шаг 3: выделить ячейки строки 600 RPM в столбцах 11–74. Блок "Blending" при выделении нескольких
    // ячеек на стенде скрыт — он применяется к одной ячейке из выделения (600 RPM / 37).
    await page.selectMapCellRange(points);
    for (const cell of cells) await page.checkClass(cell, data.selectedClass);
    await page.checkClass(page.blendingMenu, data.hiddenClass);
    await page.selectMapCell(blendPoint);
    await page.checkClass(blendCell, data.selectedClass);
    await page.checkVisibility(page.blendingMenu);

    // Шаг 4: применить каждый тип "Blending" нажатием кнопки.
    const buttonApplied: string[] = [];
    for (const type of data.buttonTypes) {
      await page.checkDeepEqual(
        await page.readCellTexts(cells),
        recorded,
        `значения ячеек ${labels} перед кнопкой "${type.name}"`,
      );
      const response = await page.applyBlendingButton(type.name, type.changesNeighbours);

      // 4.1 — тип активен; сохранение принято; выбранная ячейка без изменений; соседние перестроены
      // ("Linear", "Quadratic") или не изменились ("None").
      await page.checkClass(
        page.getBlendingButton(type.name),
        data.activeClass,
        expected.buttonApplied,
      );
      if (response)
        await page.checkEqual(
          response.ok(),
          true,
          `сохранение мапы "${map.name}" после кнопки "${type.name}"`,
          expected.buttonApplied,
        );
      await page.checkText(blendCell, formatExactText(blendRecorded), expected.buttonApplied);
      for (const { cell, index } of neighbours) {
        const text = recorded.at(index) ?? '';
        await page.checkText(
          cell,
          type.changesNeighbours ? formatOtherText(text) : formatExactText(text),
          expected.buttonApplied,
        );
      }
      buttonApplied.push(type.name);

      // Вернуть исходные значения отменой последнего действия ("None" ничего не меняет и не сохраняет).
      if (response) await page.restoreByUndo();
      await page.checkCellTexts(cells, recorded);
    }
    await page.checkDeepEqual(
      buttonApplied,
      data.buttonTypes.map((type) => type.name),
      'типы "Blending", применённые кнопкой',
      expected.buttonApplied,
    );

    // Шаг 5: применить каждый тип "Blending" клавишей Enter (тип выбран, значение введено в "Adjust").
    const enterApplied: string[] = [];
    for (const type of data.enterTypes) {
      await page.checkDeepEqual(
        await page.readCellTexts(cells),
        recorded,
        `значения ячеек ${labels} перед Enter с типом "${type.name}"`,
      );
      const buttonResponse = await page.applyBlendingButton(type.name, type.changesNeighbours);
      await page.checkClass(page.getBlendingButton(type.name), data.activeClass);
      if (buttonResponse)
        for (const { cell, index } of neighbours)
          await page.checkText(cell, formatOtherText(recorded.at(index) ?? ''));
      const blended = await page.readCellTexts(cells);
      const response = await page.submitAdjustValue(data.enterValue);

      // 5.1 — сохранение принято; выбранная ячейка = 10.0; соседние перестроены относительно нового
      // значения ("Linear", "Quadratic") или не изменились ("None").
      await page.checkEqual(
        response.ok(),
        true,
        `сохранение мапы "${map.name}" после Enter с типом "${type.name}"`,
        expected.enterApplied,
      );
      await page.checkText(blendCell, formatExactText(data.enterResult), expected.enterApplied);
      for (const { cell, index } of neighbours) {
        const text = blended.at(index) ?? '';
        await page.checkText(
          cell,
          type.changesNeighbours ? formatOtherText(text) : formatExactText(text),
          expected.enterApplied,
        );
      }
      enterApplied.push(type.name);

      // Вернуть исходные значения отменой последнего действия: Enter, затем кнопку типа (если сохранялась).
      await page.restoreByUndo();
      if (buttonResponse) await page.restoreByUndo();
      await page.checkCellTexts(cells, recorded);
    }
    // expectedResult — текст пункта 5.1 из uiExpectedResults.json.
    await page.checkDeepEqual(
      enterApplied,
      data.enterTypes.map((type) => type.name),
      'типы "Blending", применённые клавишей Enter',
      expectedResult,
    );
  }
}
