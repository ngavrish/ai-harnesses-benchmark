import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_MAP_EDITS as data } from '../testdata/ecuProfileMapEdits.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalBlendingPage } from './ThreeDimensionalBlendingPage.w7.js';

type MapEditsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMapEditsFixtures.w7.js').test>[2]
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
 * ECU Editor собственного draft-профиля: правки мап "Vehicle Speed Limits" и
 * "Torque to Fuel Qty (EOM0)", выход кнопкой "Exit" и повторное открытие; подготовка и уборка кейса
 * AA-900759-001. Только UI (как AA-900730-001): draft этого прогона создаётся через "READ-ONLY MODE" →
 * "Create" из строки "AAT-REAL pub 5" на вкладке PUBLIC, открывается у своей строки DRAFT и удаляется
 * по id через 3dot вкладки INFO; ответы стенда только ожидаются на запросы, которые отправил редактор.
 */
export class EcuProfileMapEditsPage extends ThreeDimensionalBlendingPage {
  /**
   * Возвращает имя draft-профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит ячейки строки 600 RPM в столбцах 11–74 мапы "Torque to Fuel Qty (EOM0)".
   * @returns Локаторы ячеек в порядке столбцов.
   */
  get fuelRowCells(): Locator[] {
    const { row, columns } = data.fuelQuantity;
    return columns.map((column) => this.getPointCell({ x: column.x, y: row.y }));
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
   * Находит поле ввода значения параметра открытой мапы.
   * @param name Имя параметра.
   * @returns Локатор поля ввода.
   */
  getParameterInput(name: string): Locator {
    return this.getParameterRow(name).locator('.parameter-value input');
  }

  /**
   * Выбирает мапу верхнего уровня дерева "ECM MAPS" и дожидается её заголовка.
   * @param name Имя мапы.
   */
  async selectMap(name: string): Promise<void> {
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    const header = this.openedMapName.filter({ hasText: formatExactText(name) });
    const title = this.getTreeNode([name]).locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.treeNodeTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeNodeTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Дожидается, пока открытый редактор закончит загрузку данных: в занятом загрузкой редакторе
   * выделение ячеек обрабатывается с опозданием.
   */
  async waitForEditorIdle(): Promise<void> {
    const path = new URL(this.editorPage.url()).pathname;
    await test.step(`Дождаться окончания загрузки ECU Editor [путь=${path}]`, () =>
      this.editorPage.waitForLoadState('networkidle', { timeout: data.editorIdleTimeoutMs }));
  }

  /**
   * Заменяет значение параметра открытой мапы и дожидается ответа стенда на сохранение, которое
   * отправил редактор.
   * @param name Имя параметра.
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение значения.
   */
  async applyMapParameterValue(name: string, value: string): Promise<Response> {
    const saved = this.startMapSaveWait();
    const input = this.getParameterInput(name);
    await this.fill(input, value);
    await this.press(input, 'Enter');
    return saved();
  }

  /**
   * Выделенным ячейкам задаёт значение в поле "Adjust" (выражение с префиксом), нажимает Enter и
   * дожидается ответа стенда на сохранение мапы.
   * @param value Новое значение.
   * @param operator Префикс выражения поля "Adjust": "=" задаёт значение.
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitCellsValue(value: string, operator: string): Promise<Response> {
    const saved = this.startMapSaveWait();
    await this.fill(this.adjustInput, `${operator}${value}`);
    await this.press(this.adjustInput, 'Enter');
    return saved();
  }

  /**
   * Выбирает мапу "Torque to Fuel Qty (EOM0)" и проверяет заголовки строки 600 RPM и столбцов 11–74.
   */
  async openFuelQuantityMap(): Promise<void> {
    const { name, row, columns } = data.fuelQuantity;
    await this.selectThreeDimensionalMap();
    await this.checkText(this.openedMapName, formatExactText(name));
    await this.checkText(this.getRowHeader(row.y), formatExactText(row.label));
    for (const column of columns)
      await this.checkText(this.getColumnHeader(column.x), formatExactText(column.label));
  }

  /**
   * Читает тексты ячеек строки 600 RPM в столбцах 11–74.
   * @returns Тексты ячеек в порядке столбцов.
   */
  async readFuelRowTexts(): Promise<string[]> {
    const texts: string[] = [];
    for (const cell of this.fuelRowCells) {
      await this.checkText(cell, /\d/);
      texts.push(((await cell.textContent()) ?? '').trim());
    }
    return texts;
  }

  /**
   * Шаг 1: правки мапы 1 "Vehicle Speed Limits" (81 → 85, 112 → 110).
   */
  async applySpeedLimitEdits(): Promise<void> {
    const { name, parameters } = data.speedLimits;
    await this.selectMap(name);
    for (const parameter of parameters) {
      const input = this.getParameterInput(parameter.name);
      // Без исходного значения из Test Data правка "было → стало" не имела бы смысла.
      await this.checkValue(input, parameter.initialValue);
      const response = await this.applyMapParameterValue(parameter.name, parameter.newValue);
      await this.checkEqual(response.ok(), true, `сохранение "${parameter.name}" принято стендом`);
      await this.checkValue(input, parameter.newValue);
    }
  }

  /**
   * Шаг 1: правки мапы 2 "Torque to Fuel Qty (EOM0)" (строка 600 RPM, столбцы 11–74 → 15.0);
   * исходные значения ячеек записываются перед правкой.
   * @returns Исходные тексты ячеек строки 600 RPM в столбцах 11–74.
   */
  async applyFuelQuantityEdits(): Promise<string[]> {
    const { row, columns, newValue, adjustPrefix } = data.fuelQuantity;
    await this.openFuelQuantityMap();
    await this.waitForEditorIdle();
    const initial = await this.readFuelRowTexts();
    // Если исходные значения уже 15.0, проверка 3.1 прошла бы без сохранения правки.
    await this.checkEqual(
      initial.every((text) => Number(text) !== Number(newValue)),
      true,
      `исходные значения строки ${row.label} (${initial.join(', ')}) отличаются от ${newValue}`,
    );
    await this.selectMapCellRange(columns.map((column) => ({ x: column.x, y: row.y })));
    for (const cell of this.fuelRowCells)
      await this.checkClass(cell, /\bsheet-map-cell-selected\b/);
    const response = await this.submitCellsValue(newValue, adjustPrefix);
    await this.checkEqual(
      response.ok(),
      true,
      `сохранение мапы "${data.fuelQuantity.name}" принято стендом`,
    );
    for (const cell of this.fuelRowCells) await this.checkText(cell, formatExactText(newValue));
    return initial;
  }

  /**
   * Нажимает "Exit" и дожидается закрытия вкладки редактора. Вкладка закрывается прямо во время клика,
   * и Playwright тогда сообщает о закрытой странице: это успех, если вкладка действительно закрыта.
   */
  override async closeEditorWithExit(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor) return;
    try {
      await super.closeEditorWithExit();
    } catch (error) {
      if (!editor.isClosed()) throw error;
    }
  }

  /**
   * Сценарий AA-900759-001: правки мап "Vehicle Speed Limits" и "Torque to Fuel Qty (EOM0)"
   * собственного draft-профиля сохраняются после "Exit" и повторного "Open in Editor".
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapEditsPersist({
    mapEditsPage: page,
    expectedResult,
  }: MapEditsFixtures): Promise<void> {
    const { speedLimits, fuelQuantity, expected } = data;

    // Шаг 1: открыть draft-профиль в ECU Editor и внести правки в мапу 1 и мапу 2.
    await page.openCaseDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.applySpeedLimitEdits();
    await page.applyFuelQuantityEdits();

    // Шаг 2: нажать "Exit" — вкладка редактора закрывается.
    await page.closeEditorWithExit();

    // Шаг 3: открыть профиль заново ("Open in Editor" в меню профиля).
    await page.openCaseDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));

    // 3.1 — мапа 1: оба параметра сохранили новые значения.
    await page.selectMap(speedLimits.name);
    for (const parameter of speedLimits.parameters)
      await page.checkValue(
        page.getParameterInput(parameter.name),
        parameter.newValue,
        expected.editsSaved,
      );

    // 3.1 — мапа 2: ячейки строки 600 RPM в столбцах 11–74 сохранили 15.0.
    await page.openFuelQuantityMap();
    const saved = formatExactText(fuelQuantity.newValue);
    const y = fuelQuantity.row.y;
    await page.checkText(page.getPointCell({ x: 1, y }), saved, expected.editsSaved);
    await page.checkText(page.getPointCell({ x: 2, y }), saved, expected.editsSaved);
    // expectedResult — текст пункта 3.1 из uiExpectedResults.json (столбец 74, x = 3).
    await page.checkText(page.getPointCell({ x: 3, y }), saved, expectedResult);
  }
}
