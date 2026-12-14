import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_MAP_MODES as data, type CaseMap } from '../testdata/ecuProfileMapModes.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileDraftEditorPage } from './EcuProfileDraftEditorPage.js';

/**
 * Точка клика по пункту дерева мап: левая часть строки. Пункт у нижнего края дерева перекрыт
 * кнопкой сворачивания панели справа, и клик по центру строки она перехватывает.
 */
const TREE_CLICK_POSITION = { x: 12, y: 8 };

type MapModesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMapModesFixtures.js').test>[2]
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
 * ECU Editor public- и draft-профиля: режим профиля и режим мап трёх типов (параметрическая,
 * 3D-таблица, осевая с 2D-графиком); подготовка и уборка кейса AA-900678-001.
 */
export class EcuProfileMapModesPage extends EcuProfileDraftEditorPage {
  /** Имя публичного профиля, который ищется в PUBLIC: сначала источник копии, затем профиль шага 1. */
  private lookupName: string = data.sourceProfileName;

  /**
   * Возвращает имя публичного профиля, который ищется и открывается в ECU Editor.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return this.lookupName;
  }

  /**
   * Возвращает имя draft-профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит ячейки данных открытой мапы (без заголовков осей X/Y).
   * @returns Локатор ячеек данных.
   */
  get dataCells(): Locator {
    return this.editorPage.locator(
      '[id^="sheet-map-cell-"]:not([id^="sheet-map-cell-x-"]):not([id^="sheet-map-cell-y-"])',
    );
  }

  /**
   * Находит ячейки данных открытой мапы, отмеченные только для чтения.
   * @returns Локатор ячеек только для чтения.
   */
  get readOnlyDataCells(): Locator {
    return this.dataCells.and(this.editorPage.locator('.sheet-map-cell-read-only'));
  }

  /**
   * Находит первую ячейку данных открытой мапы.
   * @returns Локатор ячейки.
   */
  get firstDataCell(): Locator {
    return this.editorPage.locator('#sheet-map-cell-0-0');
  }

  /**
   * Находит поле ввода значения выделенных ячеек (есть только в режиме редактирования).
   * @returns Локатор поля ввода.
   */
  get adjustInput(): Locator {
    return this.editorPage.locator('#adjustInput');
  }

  /**
   * Находит дочерний узел дерева мап по имени.
   * @param parent Родительский узел.
   * @param name Имя дочернего узла.
   * @returns Локатор узла.
   */
  getTreeChild(parent: Locator, name: string): Locator {
    return parent
      .locator('[id$="_groups"]')
      .first()
      .locator(':scope > .catalog')
      .filter({
        has: this.editorPage.locator(':scope > .menu-item-name .name-fullname', {
          hasText: formatExactText(name),
        }),
      });
  }

  /**
   * Раскрывает свёрнутую группу узла дерева мап одним кликом и дожидается её показа.
   * @param node Узел дерева.
   */
  async expandCollapsedGroup(node: Locator): Promise<void> {
    const groups = node.locator('[id$="_groups"]').first();
    if (await groups.isVisible()) return;
    await node
      .locator(':scope > .menu-item-name')
      .click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
    await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
  }

  /**
   * Раскрывает узел дерева мап, если его группа скрыта: клик в занятом загрузкой редакторе
   * обрабатывается с задержкой, повторный клик по раскрытому узлу свернул бы его.
   * @param node Узел дерева.
   * @param name Имя узла.
   */
  async expandTreeNode(node: Locator, name: string): Promise<void> {
    const groups = node.locator('[id$="_groups"]').first();
    await test.step(`Открыть узел дерева мап [узел=${name}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible()))
          await node
            .locator(':scope > .menu-item-name')
            .click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
        await groups.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу в левой секции по пути в дереве "ECM MAPS" и дожидается её заголовка.
   * @param map Мапа кейса.
   */
  async selectMapByPath(map: CaseMap): Promise<void> {
    await this.expandMapRoot();
    let node = this.mapRoot;
    const ancestors: Locator[] = [];
    for (const [index, name] of map.path.entries()) {
      node = this.getTreeChild(node, name);
      if (index < map.path.length - 1) {
        await this.expandTreeNode(node, name);
        ancestors.push(node);
      }
    }
    const header = this.openedMapName.filter({ hasText: formatExactText(map.name) });
    const title = node.locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${map.name}]`, () =>
      expect(async () => {
        // Запоздалый клик раскрытия мог свернуть группу пути: она раскрывается заново.
        for (const ancestor of ancestors) await this.expandCollapsedGroup(ancestor);
        if (!(await header.isVisible()))
          await title.click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Создаёт draft-профиль кейса: "AAT-REAL ECMTCM 1" в ECU Editor → "READ-ONLY MODE" →
   * "PROFILE NAME" → "Create"; закрывает редактор кнопкой "Exit".
   */
  override async createCaseDraft(): Promise<void> {
    await this.openProfileInEditor();
    await this.openEditableCopyModal();
    await this.fillCopyName(this.caseCopyName);
    const isCreated = await this.submitEditableCopy();
    await this.checkEqual(isCreated, true, 'создание draft-профиля принято стендом');
    await this.closeEditorWithExit();
  }

  /**
   * Выполняет вход техником A. Если стенд не довёл вход до портала (завис на транзитной странице "/"
   * после "Access now" или потерял клик "Log in"), сбрасывает cookies и входит заново с формы входа.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
      return;
    } catch (error) {
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
    }
    await test.step(`Очистить cookies сессии [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.context().clearCookies());
    await super.logIn();
  }

  /**
   * Выполняет Preconditions: вход техником A, draft-профиль "AA-900678 draft" (с меткой прогона),
   * публичный профиль "AAT-REAL ECMTCM public", стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    this.lookupName = data.sourceProfileName;
    await super.prepareCase();
    this.lookupName = data.publicProfileName;
    await this.findCaseProfile();
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Выбирает мапу public-профиля и проверяет, что она открыта только для чтения (пункт 2.1).
   * @param map Мапа кейса.
   */
  async checkMapReadOnly(map: CaseMap): Promise<void> {
    const expected = `${data.expected.mapsReadOnly} [мапа=${map.name}]`;
    await this.selectMapByPath(map);
    if (map.kind === 'parameter') {
      const value = this.editorPage.locator('.parameter-table-row .parameter-value').first();
      // Значение отрисовывается после загрузки данных мапы.
      await this.checkText(value, /^\s*-?\d+(\.\d+)?\s*$/);
      await this.checkElementCount(this.parameterInputs, 0, expected);
      await this.checkAttribute(
        value.locator('[parameter-input]'),
        'readonly',
        'readonly',
        {},
        expected,
      );
      return;
    }
    await this.waitForEditorElement(this.firstDataCell);
    const cells = await this.dataCells.count();
    await this.checkEqual(cells > 0, true, `ячейки данных мапы "${map.name}"`);
    await this.checkElementCount(this.readOnlyDataCells, cells, expected);
    await this.click(this.firstDataCell);
    await this.checkElementCount(this.adjustInput, 0, expected);
  }

  /**
   * Выбирает мапу draft-профиля и проверяет, что она открыта в режиме редактирования (пункт 4.1).
   * @param map Мапа кейса.
   */
  async checkMapEditable(map: CaseMap): Promise<void> {
    const expected = `${data.expected.mapsEditable} [мапа=${map.name}]`;
    await this.selectMapByPath(map);
    if (map.kind === 'parameter') {
      await this.waitForEditorElement(this.parameterInputs.first());
      await this.checkEditable(this.parameterInputs.first(), {}, expected);
      return;
    }
    await this.waitForEditorElement(this.firstDataCell);
    await this.checkEqual(
      (await this.dataCells.count()) > 0,
      true,
      `ячейки данных мапы "${map.name}"`,
    );
    await this.checkElementCount(this.readOnlyDataCells, 0, expected);
    await this.click(this.firstDataCell);
    await this.checkEditable(this.adjustInput, {}, expected);
  }

  /**
   * Сценарий AA-900678-001: мапы трёх типов открываются только для чтения в public-профиле
   * и в режиме редактирования в draft-профиле.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapModes({
    mapModesPage: page,
    expectedResult,
  }: MapModesFixtures): Promise<void> {
    const { maps, expected } = data;

    // Шаг 1: открыть public-профиль в ECU Editor; 1.1 — режим Read-only.
    await page.openProfileInEditor();
    // В контейнере есть скрытая до наведения надпись "MAKE EDITABLE": проверяется видимая надпись режима.
    await page.checkVisibility(
      page.readOnlyButton.getByText(data.readOnlyText, { exact: true }),
      expected.publicReadOnly,
    );
    await page.checkElementCount(page.editStatus, 0, expected.publicReadOnly);

    // Шаг 2: по очереди выбрать три мапы; 2.1 — все только для чтения.
    for (const map of maps) await page.checkMapReadOnly(map);
    await page.closeEditorWithExit();

    // Шаг 3: открыть draft-профиль в ECU Editor; 3.1 — режим редактирования.
    await page.openDraftInEditor();
    await page.checkText(
      page.editorProfileName,
      formatExactText(data.copyName),
      expected.draftEditMode,
    );
    await page.checkElementCount(page.readOnlyButton, 0, expected.draftEditMode);
    await page.checkElementCount(page.editStatus, 1, expected.draftEditMode);

    // Шаг 4: по очереди выбрать три мапы; 4.1 — все в режиме редактирования.
    for (const map of maps) await page.checkMapEditable(map);
    // Последняя мапа (осевая) по-прежнему открыта: ни одной ячейки только для чтения.
    await page.checkElementCount(page.readOnlyDataCells, 0, expectedResult);
  }
}
