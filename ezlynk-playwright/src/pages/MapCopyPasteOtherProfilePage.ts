import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { MAP_COPY_PASTE_OTHER_PROFILE as data } from '../testdata/mapCopyPasteOtherProfile.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';

type CopyPasteFixtures = Parameters<
  Parameters<typeof import('../testdata/mapCopyPasteOtherProfileFixtures.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

type CaseProfile = { origin: string; folder: ProfileFolder; copyName: string };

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
 * Разбирает id ячеек таблицы мапы в индексы строки и столбца.
 * @param ids Значения атрибута id ячеек.
 * @returns Индексы ячеек в порядке строк и столбцов.
 */
function parseCellIds(ids: string[]): Array<{ row: number; column: number }> {
  return ids
    .map((id) => {
      const match = data.cellIdPattern.exec(id);
      return { row: Number(match?.[1]), column: Number(match?.[2]) };
    })
    .sort((a, b) => a.row - b.row || a.column - b.column);
}

/**
 * Папки Cal ID F_SUPERDUTY_1112_67LCA, черновые копии профилей A и B и их вкладки ECU Editor:
 * копирование диапазона мапы "Torque axis Tq to Fuel Qty (EOM2)" клавишами Ctrl+C в профиле A и вставка
 * Ctrl+V в профиле B; подготовка и уборка кейса AA-900736-001.
 */
export class MapCopyPasteOtherProfilePage extends EcuProfileCreationPage {
  /** Id черновых копий профилей, созданных этим прогоном (имя копии → id). */
  private readonly copies = new Map<string, number>();

  /** Вкладки ECU Editor, открытые этим прогоном. */
  private readonly editors: Page[] = [];

  /** Значения диапазона мапы профиля B, записанные перед шагом 1. */
  private targetBefore: RangeCell[] = [];

  /**
   * Возвращает последнюю открытую вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    const editor = this.editors.at(-1);
    if (!editor) throw new Error('ECU Editor не открыт');
    return editor;
  }

  /**
   * Находит корень "ECM MAPS" дерева мап редактора.
   * @returns Локатор корня дерева.
   */
  get mapRoot(): Locator {
    return this.editorPage.locator('.root-catalog').filter({
      has: this.editorPage.locator('.nav-menu-header', { hasText: formatExactText(data.map.root) }),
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
   * Находит выбранные ячейки таблицы открытой мапы.
   * @returns Локатор выбранных ячеек.
   */
  get selectedCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
  }

  /**
   * Находит поле "Adjust" активной панели таблицы.
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active #adjustInput');
  }

  /**
   * Находит окно "Create a copy".
   * @returns Локатор окна копирования.
   */
  get copyModal(): Locator {
    return this.page.locator(data.copyModal);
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
   * Возвращает id черновой копии кейса.
   * @param profile Профиль кейса.
   * @returns Идентификатор копии.
   */
  getCopyId(profile: CaseProfile): number {
    const id = this.copies.get(profile.copyName);
    if (id === undefined) throw new Error(`Копия "${profile.copyName}" не создана`);
    return id;
  }

  /**
   * Читает полный список профилей корня Cal ID через API стенда в сессии техника: ответ открытия
   * папки содержит только первую порцию строк.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня Cal ID.
   */
  async readProfileList(folder: ProfileFolder): Promise<Array<{ id: number; name: string }>> {
    const path = `${folder === 'public' ? data.api.publicList : data.api.draftList}?sortBy=name&sortDir=asc&owner=3&source=3&take=500&skip=0`;
    let body: ProfileListBody = {};
    // Стенд изредка не отвечает на запрос списка; запрос только читает данные, поэтому повторяется
    // с ограничением одной попытки. Повтор переживает и навигацию страницы во время запроса.
    await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      expect(async () => {
        await this.page.waitForLoadState('domcontentloaded');
        body = await this.page.evaluate(
          async ({ url, timeout }) => {
            const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
            if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
            return (await response.json()) as ProfileListBody;
          },
          { url: path, timeout: data.listAttemptTimeoutMs },
        );
      }).toPass({ timeout: data.apiTimeoutMs * 2 }));
    return body.profiles ?? [];
  }

  /**
   * Находит кнопку 3dot профиля на его вкладке INFO.
   * @returns Локатор кнопки меню профиля.
   */
  get infoMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu app-context-menu .dropdown-icon');
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню 3dot: список папки Cal ID подгружается
   * порциями при прокрутке и на стенде под нагрузкой не доходит до нужной строки.
   * @param folder Вкладка раздела ECU Profiles, в которой лежит профиль.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: ProfileFolder, id: number): Promise<void> {
    const root = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${root}/profile/${id}/info`);
    await this.waitForSlowElement(this.infoMenuButton);
  }

  /**
   * Открывает меню 3dot профиля на вкладке INFO и выбирает пункт.
   * @param option Текст пункта меню.
   */
  async selectInfoOption(option: string): Promise<void> {
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Создаёт черновую копию профиля кейса: 3dot исходного профиля на вкладке INFO → "Copy" → имя
   * с меткой прогона → снятый "Open in editor" → "Create" → "OK" в окне "PROFILE CREATED".
   * @param profile Исходный профиль, его папка и имя копии.
   */
  async copyCaseProfile(profile: CaseProfile): Promise<void> {
    const matches = (await this.readProfileList(profile.folder)).filter(
      (item) => item.name === profile.origin,
    );
    // Одноимённые профили сделали бы выбор исходного профиля случайным.
    if (matches.length !== 1)
      throw new Error(`Профилей "${profile.origin}" в ${profile.folder}: ${matches.length}`);
    const originId = matches[0]?.id ?? 0;
    await this.openProfileInfo(profile.folder, originId);
    const suggested = this.startSlowResponseWait(
      data.api.copyName,
      (response) => new URL(response.url()).pathname === data.api.copyName,
      data.apiTimeoutMs,
    );
    await this.selectInfoOption(data.copyOption);
    // Предложенное стендом имя приходит позже открытия окна и перезаписало бы введённое.
    await suggested();
    const nameInput = this.copyModal.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, profile.copyName);
    await this.checkValue(nameInput, profile.copyName);
    const openInEditor = this.copyModal.locator('app-check-box.open-in-editor');
    if ((await openInEditor.locator('.icon.checked').count()) > 0) await this.click(openInEditor);
    await this.checkElementCount(openInEditor.locator('.icon.checked'), 0);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      data.apiTimeoutMs,
    );
    await this.click(this.getModalButton(data.copyModal, data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, `копирование "${profile.origin}" принято стендом`);
    const { id } = (await response.json()) as { id: number };
    this.copies.set(profile.copyName, id);
    const request = response.request().postDataJSON() as { parentECUProfileId?: number };
    await this.checkEqual(request.parentECUProfileId, originId, 'копия из исходного профиля');
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', data.okButton));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает черновую копию в ECU Editor: вкладка INFO черновика → 3dot → "Open in Editor";
   * редактор открывается в новой вкладке браузера.
   * @param profile Профиль кейса.
   */
  async openDraftInEditor(profile: CaseProfile): Promise<void> {
    const id = this.getCopyId(profile);
    await this.openProfileInfo('draft', id);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.selectInfoOption(data.openInEditorOption);
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${id}]`, () => opened);
    this.editors.push(editor);
    await test.step(`Дождаться адреса ECU Editor [путь=${data.routes.editor + id}]`, () =>
      editor.waitForURL((url) => url.pathname === `${data.routes.editor}${id}`, {
        timeout: data.editorTimeoutMs,
      }));
    await this.waitForSlowElement(this.mapRoot.locator('.nav-menu-header-container'));
  }

  /**
   * Дожидается элемента с тайм-аутом загрузки редактора: страницы профиля и редактор на стенде
   * под нагрузкой загружаются дольше тайм-аута метода по умолчанию.
   * @param locator Локатор элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться элемента страницы [локатор=${locator}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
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
        await groups.waitFor({ state: 'visible', timeout: data.attemptTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Открывает мапу кейса в дереве "ECM MAPS" и дожидается первой ячейки её таблицы.
   */
  async openCaseMap(): Promise<void> {
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    for (let depth = 1; depth < data.map.path.length; depth += 1) {
      const node = this.getTreeNode(data.map.path.slice(0, depth));
      await this.expandTreeNode(
        node.locator(':scope > .menu-item-name'),
        node.locator('[id$="_groups"]').first(),
      );
    }
    // Только что открытый редактор занят загрузкой и принимает клик дольше тайм-аута метода.
    const mapItem = this.getTreeNode(data.map.path).locator(':scope > .menu-item-name');
    await test.step(`Нажать мапу в дереве [локатор=${mapItem}, ожидание=${data.editorTimeoutMs}]`, () =>
      mapItem.click({ timeout: data.editorTimeoutMs }));
    await this.waitForSlowElement(
      this.openedMapName.filter({ hasText: formatExactText(data.map.name) }),
    );
    await this.waitForSlowElement(this.getCell(data.rows[0] ?? 0, data.columns[0] ?? 0));
  }

  /**
   * Читает ячейки диапазона кейса (строки 1–2 × столбцы 1–2), которые есть в таблице открытой мапы.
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
    if (cells.length === 0) throw new Error('В таблице мапы нет ячеек диапазона кейса');
    return cells;
  }

  /**
   * Выделяет ячейки протяжкой мыши от первой до последней; только что открытая мапа обрабатывает
   * мышь с задержкой, повтор протяжки выбирает тот же диапазон.
   * @param first Первая ячейка.
   * @param last Последняя ячейка.
   * @param count Число ячеек выделения.
   */
  async selectCells(first: RangeCell, last: RangeCell, count: number): Promise<void> {
    const from = this.getCell(first.row, first.column);
    const to = this.getCell(last.row, last.column);
    await test.step(`Выбрать ячейки протяжкой мыши [от=${from}, до=${to}]`, () =>
      expect(async () => {
        await from.hover();
        await this.editorPage.mouse.down();
        await to.hover();
        await this.editorPage.mouse.up();
        await expect(this.selectedCells).toHaveCount(count, { timeout: data.attemptTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает индексы выделенных ячеек таблицы.
   * @returns Индексы выделенных ячеек в порядке строк и столбцов.
   */
  async readSelection(): Promise<Array<{ row: number; column: number }>> {
    const ids =
      await test.step(`Прочитать id выделенных ячеек [локатор=${this.selectedCells}]`, () =>
        this.selectedCells.evaluateAll((cells) => cells.map((cell) => cell.id)));
    return parseCellIds(ids);
  }

  /**
   * Ставит ожидание сохранения мапы черновика до действия, которое его вызывает.
   * @param profile Профиль кейса, открытый в редакторе.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startMapSaveWait(profile: CaseProfile): () => Promise<Response> {
    const prefix = `${data.api.mapValue}${this.getCopyId(profile)}/`;
    const pending = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.apiTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться сохранения мапы [путь=${prefix}]`, () => pending);
  }

  /**
   * Задаёт значение ячейки мапы профиля B через поле "Adjust"; правка сохраняется сразу.
   * @param column Индекс столбца ячейки первой строки.
   * @param value Новое значение.
   */
  async applyCellValue(column: number, value: string): Promise<void> {
    const cell = this.getCell(data.rows[0] ?? 0, column);
    await this.selectCells(
      { row: data.rows[0] ?? 0, column, value },
      { row: data.rows[0] ?? 0, column, value },
      1,
    );
    await this.checkClass(cell, /\bsheet-map-cell-selected\b/);
    const saved = this.startMapSaveWait(data.targetProfile);
    await this.fill(this.adjustInput, `=${value}`);
    await this.press(this.adjustInput, 'Enter');
    await this.checkEqual((await saved()).ok(), true, `сохранение ячейки 0-${column}`);
    await this.checkText(cell, formatExactText(value));
  }

  /**
   * Читает текст системного буфера обмена во вкладке редактора.
   * @returns Значения буфера по ячейкам (разделители — табуляция и перевод строки).
   */
  async readClipboardValues(): Promise<number[]> {
    const text = await test.step(`Прочитать буфер обмена [вкладка=${this.editorPage.url()}]`, () =>
      this.editorPage.evaluate(() => navigator.clipboard.readText()));
    return text
      .split(/[\t\r\n]+/)
      .filter((part) => part.trim() !== '')
      .map(Number);
  }

  /**
   * Выполняет Preconditions: вход техником A, права буфера обмена, черновые копии A и B, значения
   * диапазона мапы копии B, отличные от A, и стартовая страница "ECU Profiles".
   */
  async prepareCopyPasteCase(): Promise<void> {
    await this.logIn();
    const origin = new URL(this.page.url()).origin;
    await test.step(`Выполнить выдачу прав буфера обмена [origin=${origin}]`, () =>
      this.page.context().grantPermissions(data.clipboardPermissions, { origin }));
    await this.copyCaseProfile(data.sourceProfile);
    await this.copyCaseProfile(data.targetProfile);
    await this.openDraftInEditor(data.targetProfile);
    await this.openCaseMap();
    for (const preset of data.targetPreset) await this.applyCellValue(preset.column, preset.value);
    // Перед шагом 1: значения диапазона мапы профиля B.
    this.targetBefore = await this.readRangeCells();
    await this.closeEditors();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Закрывает вкладки ECU Editor, открытые этим прогоном.
   */
  async closeEditors(): Promise<void> {
    while (this.editors.length > 0) {
      const editor = this.editors.pop();
      if (editor && !editor.isClosed())
        await test.step(`Закрыть вкладку ECU Editor [адрес=${editor.url()}]`, () => editor.close());
    }
  }

  /**
   * Удаляет черновые копии этого прогона из DRAFT: вкладка INFO копии → 3dot → "Delete" → "Delete"
   * в окне "DELETE 1 ITEM"; вместе с копией B уходят вставленные в её мапу значения.
   */
  async deleteCaseCopies(): Promise<void> {
    if (this.copies.size === 0) return;
    for (const [name, id] of [...this.copies]) {
      const drafts = await this.readProfileList('draft');
      if (drafts.some((profile) => profile.id === id && isRunName(profile.name))) {
        await this.openProfileInfo('draft', id);
        await this.selectInfoOption(data.deleteOption);
        await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
        const deleted = this.startSlowResponseWait(
          data.api.deleteItems,
          (response) =>
            response.request().method() === 'DELETE' &&
            new URL(response.url()).pathname === data.api.deleteItems,
          data.apiTimeoutMs,
        );
        await this.click(this.getModalButton(data.deleteModal, data.deleteOption));
        await this.checkEqual((await deleted()).ok(), true, `удаление копии "${name}"`);
      }
      this.copies.delete(name);
    }
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor и удаляет черновые копии; ошибка одного шага
   * не пропускает следующий.
   */
  async cleanUpCopyPasteCase(): Promise<void> {
    await cleanUpAll([() => this.closeEditors(), () => this.deleteCaseCopies()]);
  }

  /**
   * Сценарий AA-900736-001: диапазон мапы профиля A, скопированный Ctrl+C, вставляется Ctrl+V
   * в профиль B в диапазон того же размера с теми же значениями.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyPastedToOtherProfile({
    copyPasteProfilePage: page,
    expectedResult,
  }: CopyPasteFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть черновик A в ECU Editor и мапу; перед шагом 2 — значения диапазона A.
    await page.openDraftInEditor(data.sourceProfile);
    await page.openCaseMap();
    const source = await page.readRangeCells();
    const sourceSize = formatRangeSize(source);
    // Без этой проверки 5.1 прошла бы и без вставки, если значения B уже совпадали с A.
    await page.checkEqual(
      page.targetBefore.map((cell) => cell.value).join('/') ===
        source.map((cell) => cell.value).join('/'),
      false,
      'значения B перед шагом 1 отличаются от A',
    );

    // Шаг 2: выделить диапазон и скопировать Ctrl+C.
    const first = source.at(0) ?? { row: 0, column: 0, value: '' };
    const last = source.at(-1) ?? first;
    await page.selectCells(first, last, source.length);
    await page.checkEqual(formatRangeSize(await page.readSelection()), sourceSize, 'выделение A');
    await page.press(page.getCell(last.row, last.column), data.copyKey);
    const copied = await page.readClipboardValues();
    await page.checkEqual(copied.length, source.length, 'число скопированных значений');

    // Шаг 3: открыть черновик B в ECU Editor.
    await page.openDraftInEditor(data.targetProfile);

    // Шаг 4: мапа, ячейка строки 1 столбца 1, Ctrl+V; 4.1 — вставка занимает диапазон той же формы.
    await page.openCaseMap();
    await page.selectCells(first, first, 1);
    const saved = page.startMapSaveWait(data.targetProfile);
    await page.press(page.getCell(first.row, first.column), data.pasteKey);
    const response = await saved();
    await page.checkElementCount(page.selectedCells, source.length, expected.size);
    const pasted = await page.readSelection();
    await page.checkEqual(formatRangeSize(pasted), sourceSize, 'размер вставки', expected.size);
    await page.checkDeepEqual(
      pasted,
      source.map(({ row, column }) => ({ row, column })),
      'ячейки вставки',
      expected.size,
    );

    // Шаг 5: 5.1 — каждая ячейка назначения равна значению той же позиции профиля A.
    await page.checkEqual(response.ok(), true, `сохранение мапы ${data.map.name}`, expected.values);
    for (const cell of source)
      await page.checkText(
        page.getCell(cell.row, cell.column),
        formatExactText(cell.value),
        expected.values,
      );
    const body = response.request().postDataJSON() as MapSaveBody;
    await page.checkDeepEqual(
      source.map((cell) => body.x?.data?.at(cell.column)),
      copied,
      'сохранённые значения диапазона B равны скопированным из A',
      expectedResult,
    );
  }
}
