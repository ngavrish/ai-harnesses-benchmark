import { test, type Locator, type Page, type Request } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_READ_ONLY_EDITOR as data } from '../testdata/ecuProfileReadOnlyEditor.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';

type ReadOnlyEditorFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReadOnlyEditorFixtures.js').test>[2]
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
 */
export class EcuProfileReadOnlyEditorPage extends EcuProfileCanCommandPage {
  /** Вкладка ECU Editor, открытая пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /** Идентификатор публичного профиля кейса. */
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
   * Возвращает вкладку ECU Editor, если она открыта и не закрыта.
   * @returns Браузерная страница редактора или undefined.
   */
  protected get editorPageIfOpen(): Page | undefined {
    return this.editor && !this.editor.isClosed() ? this.editor : undefined;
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
   * Возвращает имя публичного профиля кейса, который открывается в ECU Editor.
   * @returns Имя профиля.
   */
  protected get sourceProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает вкладку папки Cal ID, в которой лежит профиль кейса.
   * @returns Вкладка списка профилей.
   */
  protected get caseFolder(): 'public' | 'draft' {
    return 'public';
  }

  /**
   * Возвращает адрес API списка профилей вкладки кейса.
   * @returns Путь запроса списка профилей с параметрами.
   */
  protected get caseListUrl(): string {
    return data.api.publicList;
  }

  /**
   * Запоминает вкладку ECU Editor и начинает учёт её запросов изменения значений мап.
   * @param editor Вкладка редактора.
   */
  protected attachEditor(editor: Page): void {
    this.editor = editor;
    editor.on('request', (request) => this.recordSaveRequest(request));
  }

  /**
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`).first();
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
   * Выполняет вход техником A. Если вход не завершился (таймаут загрузки, сетевой сбой, потерянный клик
   * "Access now"): уже открытый портал принимается как есть, с выбора портала заново выбирается
   * TECHNICIAN после перезагрузки страницы, иначе вход повторяется с формы.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch {
      const url = new URL(this.page.url());
      const isPortal = url.pathname.startsWith('/wp/');
      if (isPortal && !url.pathname.startsWith(data.routes.onboarding)) return;
      if (!isPortal) {
        await super.logIn();
        return;
      }
      await test.step(`Открыть выбор портала заново [путь=${data.routes.onboarding}]`, () =>
        this.page.reload({ timeout: data.apiTimeoutMs }));
      await this.waitForPortalChooser(this.page);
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
   * Находит id профиля кейса по имени: засеянный — по постоянному id, иначе в списке вкладки кейса.
   */
  async findCaseProfile(): Promise<void> {
    this.caseProfileId = await this.findFolderProfileId(this.caseFolder, this.sourceProfileName);
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль кейса, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.findCaseProfile();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Прокручивает таблицу папки Cal ID, пока строка профиля не подгрузится.
   * @param row Строка профиля.
   */
  async scrollToProfileRow(row: Locator): Promise<void> {
    await test.step(`Прокрутить таблицу до строки профиля [id=${this.caseProfile}]`, () =>
      expect(async () => {
        if ((await row.count()) === 0) await this.scrollToListRow(row);
        await row.waitFor({ state: 'attached', timeout: data.rowsPageTimeoutMs });
      }).toPass({ timeout: data.apiTimeoutMs }));
  }

  /**
   * Открывает профиль в ECU Editor: вкладка папки Cal ID (по умолчанию PUBLIC) → 3dot строки →
   * "Open in Editor"; редактор открывается в новой вкладке браузера.
   */
  async openProfileInEditor(): Promise<void> {
    const row = this.getProfileRowById(this.caseProfile);
    await this.openFolderAtRow(this.caseFolder, row);
    await this.scrollToProfileRow(row);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.openInEditorOption));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${this.caseProfile}]`, () =>
      opened);
    this.attachEditor(editor);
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
