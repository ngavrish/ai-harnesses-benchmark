import { test, type Locator, type Response } from '@playwright/test';
import { TWO_DIMENSIONAL_BLENDING as data } from '../testdata/twoDimensionalBlending.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileEditorAccessPage } from './EcuProfileEditorAccessPage.w5.js';

type BlendingFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalBlendingFixtures.js').test>[2]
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
 * Черновик, вкладка редактора, дерево мап и Cleanup — как в AA-900673-001.
 */
export class TwoDimensionalBlendingPage extends EcuProfileEditorAccessPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseProfileName(): string {
    return data.profileName;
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
    return this.getCell(0, index);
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
