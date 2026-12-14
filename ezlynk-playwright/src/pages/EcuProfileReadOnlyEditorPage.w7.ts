import { test, type Locator, type Page, type Request } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_READ_ONLY_EDITOR as data } from '../testdata/ecuProfileReadOnlyEditor.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type ReadOnlyEditorFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReadOnlyEditorFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor публичного профиля (отдельная вкладка браузера): режим Read-only, дерево мап,
 * параметры мапы "Vehicle Speed Limits"; подготовка и уборка кейса AA-900674-001.
 * Всё делается через UI: строка профиля ищется в папке PUBLIC прокруткой с догрузкой порций,
 * id профиля читается из атрибута test-id строки.
 */
export class EcuProfileReadOnlyEditorPage extends EcuProfileBinaryDownloadPage {
  /** Вкладка ECU Editor, открытая пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор публичного профиля кейса, прочитанный со строки таблицы. */
  private caseProfileId: number | undefined;

  /** Запросы изменения значений мап, отправленные вкладкой редактора. */
  private readonly saveRequests: string[] = [];

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
  }

  /**
   * Возвращает идентификатор публичного профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseProfile(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не найден');
    return this.caseProfileId;
  }

  /**
   * Находит строки таблицы папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профиля кейса "AAT-REAL ECMTCM public" по точному имени.
   * @returns Локатор строк таблицы.
   */
  get caseRowsByName(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(data.profileName) }),
    });
  }

  /**
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит пункт открытого меню 3dot по тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку "READ-ONLY MODE" открытого редактора.
   * @returns Локатор кнопки режима только чтения.
   */
  get readOnlyButton(): Locator {
    return this.editorPage.locator('.readonly-container');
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
      has: this.editorPage.locator('.nav-menu-header', { hasText: formatExactText(data.mapRoot) }),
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
   * Находит строку параметра открытой мапы по имени.
   * @param name Имя параметра.
   * @returns Локатор строки параметра.
   */
  getParameterRow(name: string): Locator {
    return this.editorPage.locator('.parameter-table-row').filter({
      has: this.editorPage.locator('.parameter-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит ячейку значения параметра открытой мапы.
   * @param name Имя параметра.
   * @returns Локатор ячейки значения.
   */
  getParameterValue(name: string): Locator {
    return this.getParameterRow(name).locator('.parameter-value');
  }

  /**
   * Находит поля ввода значений всех параметров открытой мапы.
   * @returns Локатор полей ввода.
   */
  get parameterInputs(): Locator {
    return this.editorPage.locator(
      '.parameter-table-row .parameter-value input, .parameter-table-row .parameter-value [contenteditable="true"]',
    );
  }

  /**
   * Находит кнопку "Exit" редактора.
   * @returns Локатор кнопки выхода.
   */
  get exitButton(): Locator {
    return this.editorPage.locator('.ecu-editor-exit-menu__button');
  }

  /**
   * Выполняет вход техником A; если стенд потерял клик "Access now" и оставил выбор портала,
   * выбирает портал TECHNICIAN ещё раз; при сетевом сбое стенда (net::ERR_*) входит повторно.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (error instanceof Error && error.message.includes('net::ERR_')) {
        await super.logIn();
        return;
      }
      if (!this.page.url().includes(data.routes.onboarding)) throw error;
      await this.click(this.page.getByText('Access now', { exact: true }).first());
      await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, () =>
        this.page.waitForURL(
          (url) =>
            url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
          { timeout: data.apiTimeoutMs, waitUntil: 'commit' },
        ));
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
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
   * Открывает папку Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию и догружает порции
   * до строки профиля; если порция оборвалась и строки нет, папка открывается заново.
   * @param row Строка профиля.
   */
  async openFolderAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${data.routes.publicFolder}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в папке ${data.calId} (public): ${row}`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Открывает профиль в ECU Editor: папка Cal ID вкладки PUBLIC у строки профиля → 3dot строки →
   * "Open in Editor"; редактор открывается в новой вкладке браузера.
   */
  async openProfileInEditor(): Promise<void> {
    await this.openFolderAtRow(this.caseRowsByName);
    // Одноимённые профили сделали бы выбор профиля случайным.
    await this.checkElementCount(this.caseRowsByName, 1);
    this.caseProfileId = await this.readRowProfileId(this.caseRowsByName);
    const row = this.getProfileRowById(this.caseProfile);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.openInEditorOption));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseProfile}]`, () =>
      opened);
    this.editor = editor;
    editor.on('request', (request) => this.recordSaveRequest(request));
    const path = `${data.routes.editor}${this.caseProfile}`;
    await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
      editor.waitForURL((url) => url.pathname === path, { timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
  }

  /**
   * Запоминает запрос вкладки редактора, если он изменяет значения мап (не GET к API значений).
   * @param request Исходящий запрос редактора.
   */
  recordSaveRequest(request: Request): void {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith(data.api.mapValue))
      this.saveRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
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
   * Раскрывает корень "ECM MAPS", если его группа скрыта: в только что открытом редакторе клик
   * обрабатывается с задержкой, повторный клик по раскрытому узлу свернул бы его.
   */
  async expandMapRoot(): Promise<void> {
    const title = this.mapRoot.locator('.nav-menu-header-container');
    const groups = this.mapRoot.locator('[id$="_groups"]').first();
    await test.step(`Открыть узел дерева мап [узел=${data.mapRoot}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible())) await title.click();
        await groups.waitFor({ state: 'visible', timeout: data.treeNodeTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу верхнего уровня дерева "ECM MAPS" и дожидается её заголовка.
   * @param name Имя мапы.
   */
  async selectMap(name: string): Promise<void> {
    await this.expandMapRoot();
    const node = this.mapRoot
      .locator('[id$="_groups"]')
      .first()
      .locator(':scope > .catalog')
      .filter({
        has: this.editorPage.locator(':scope > .menu-item-name .name-fullname', {
          hasText: formatExactText(name),
        }),
      });
    await this.click(node.locator(':scope > .menu-item-name'));
    await this.waitForEditorElement(this.openedMapName.filter({ hasText: formatExactText(name) }));
  }

  /**
   * Пытается изменить значение параметра: клик, двойной клик, ввод с клавиатуры и Enter.
   * @param value Ячейка значения параметра.
   */
  async performEditAttempt(value: Locator): Promise<void> {
    await this.click(value);
    await test.step(`Выполнить двойной клик [локатор=${value}]`, () => value.dblclick());
    await test.step(`Выполнить ввод с клавиатуры [значение=${data.attemptValue}]`, () =>
      this.editorPage.keyboard.type(data.attemptValue));
    await test.step(`Нажать клавишу в редакторе [клавиша=${'Enter'}]`, () =>
      this.editorPage.keyboard.press('Enter'));
  }

  /**
   * Нажимает "Exit" и дожидается закрытия вкладки редактора без сохранения.
   */
  async closeEditorWithExit(): Promise<void> {
    const editor = this.editor;
    if (!editor || editor.isClosed()) return;
    const closed = editor.waitForEvent('close', { timeout: data.apiTimeoutMs });
    closed.catch(() => undefined);
    await this.click(this.exitButton);
    await test.step(`Дождаться закрытия вкладки ECU Editor [id=${this.caseProfileId}]`, () =>
      closed);
    this.editor = undefined;
  }

  /**
   * Выполняет Cleanup: закрывает ECU Editor кнопкой "Exit"; если она не сработала — закрывает вкладку.
   * Кейс ничего не создаёт на стенде, поэтому удалять нечего.
   */
  async cleanUpCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeEditorWithExit(),
      async () => {
        if (this.editor && !this.editor.isClosed()) await this.editor.close();
      },
    ]);
  }

  /**
   * Сценарий AA-900674-001: public-профиль открывается в ECU Editor в Read-only режиме,
   * значения мапы "Vehicle Speed Limits" изменить нельзя.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkPublicProfileReadOnly({
    readOnlyEditorPage: page,
    expectedResult,
  }: ReadOnlyEditorFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1: открыть профиль в ECU Editor; 1.1 — режим Read-only.
    await page.openProfileInEditor();
    // В контейнере есть скрытая до наведения надпись "MAKE EDITABLE": проверяется видимая надпись режима.
    await page.checkVisibility(
      page.readOnlyButton.getByText(data.readOnlyText, { exact: true }),
      expected.readOnly,
    );
    await page.checkElementCount(page.editStatus, 0, expected.readOnly);

    // Шаг 2: попытаться изменить значение в мапе "Vehicle Speed Limits"; 2.1 — редактирование недоступно.
    await page.selectMap(map.name);
    const value = page.getParameterValue(map.parameter);
    // Значение отрисовывается после загрузки данных мапы; без числа сравнение "до/после" было бы пустым.
    await page.checkText(value, /^\s*-?\d+(\.\d+)?\s*$/);
    const before = (await value.innerText()).trim();
    await page.performEditAttempt(value);
    await page.checkElementCount(page.parameterInputs, 0, expected.noEditing);
    await page.checkAttribute(
      value.locator('[parameter-input]'),
      'readonly',
      'readonly',
      {},
      expected.noEditing,
    );
    await page.checkText(value, formatExactText(before), expected.noEditing);
    await page.checkDeepEqual(page.saveRequests, [], 'запросы сохранения значений', expectedResult);
  }
}
