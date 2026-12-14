import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as editorData } from '../testdata/ecuProfileDraftEditor.js';
import { ECU_PROFILE_MAP_EDITS as data } from '../testdata/ecuProfileMapEdits.js';
import { isRunName } from '../testdata/runData.js';
import { ThreeDimensionalCellsValueChangePage } from './ThreeDimensionalCellsValueChangePage.js';

type MapEditsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMapEditsFixtures.js').test>[2]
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
 * AA-900759-001. Draft-профиль, открытие из DRAFT, выбор 3D-мапы, выделение ячеек и поле "Adjust" —
 * как в AA-900728-001.
 */
export class EcuProfileMapEditsPage extends ThreeDimensionalCellsValueChangePage {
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
   * Удаляет копии кейса этого прогона, которые есть в текущем списке DRAFT (по id созданной копии
   * или по имени с меткой прогона). Копия, которой в списке уже нет, не ищется в таблице: иначе
   * уборка ждала бы строку, которой не будет.
   */
  override async deleteCaseCopies(): Promise<void> {
    let createdId: number | undefined;
    try {
      createdId = this.caseCopyId;
    } catch {
      createdId = undefined;
    }
    const drafts = await this.readDraftProfiles();
    const ids = drafts
      .filter(
        (profile) =>
          profile.id === createdId ||
          (profile.name === this.caseCopyName && isRunName(profile.name)),
      )
      .map((profile) => profile.id);
    for (const id of new Set(ids)) await this.deleteDraftProfile(id);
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
   * Заменяет значение параметра открытой мапы и дожидается ответа стенда на сохранение.
   * @param name Имя параметра.
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение значения.
   */
  async applyMapParameterValue(name: string, value: string): Promise<Response> {
    const prefix = `${editorData.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: editorData.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    const input = this.getParameterInput(name);
    await this.fill(input, value);
    await this.press(input, 'Enter');
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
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
    const response = await this.submitAxisValue(newValue, adjustPrefix);
    await this.checkEqual(
      response.ok(),
      true,
      `сохранение мапы "${data.fuelQuantity.name}" принято стендом`,
    );
    for (const cell of this.fuelRowCells) await this.checkText(cell, formatExactText(newValue));
    return initial;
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
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.applySpeedLimitEdits();
    await page.applyFuelQuantityEdits();

    // Шаг 2: нажать "Exit" — вкладка редактора закрывается.
    await page.closeEditorWithExit();

    // Шаг 3: открыть профиль заново ("Open in Editor" в меню профиля).
    await page.openDraftInEditor();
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
