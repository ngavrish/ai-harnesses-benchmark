import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as editorData } from '../testdata/ecuProfileDraftEditor.js';
import { TWO_DIMENSIONAL_CHART_SELECTION as chartData } from '../testdata/twoDimensionalChartSelection.js';
import { TWO_DIMENSIONAL_SMOOTHING as data } from '../testdata/twoDimensionalSmoothing.js';
import { TwoDimensionalCellsValueChangePage } from './TwoDimensionalCellsValueChangePage.js';

type SmoothingFixtures = Parameters<
  Parameters<typeof import('../testdata/twoDimensionalSmoothingFixtures.js').test>[2]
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
 * Считает излом ряда из трёх соседних значений: модуль второй разности |v0 − 2·v1 + v2|.
 * @param values Значения ячеек по порядку.
 * @returns Модуль второй разности.
 */
function getBend(values: number[]): number {
  const [first = 0, middle = 0, last = 0] = values;
  return Math.abs(first - 2 * middle + last);
}

/**
 * ECU Editor чернового профиля: мапа с 2D-графиком "Torque axis Tq to Fuel Qty (EOM0)", применение
 * "Smoothing" к нескольким выбранным ячейкам; подготовка и уборка кейса AA-900719-001. Черновой
 * профиль, выбор ячеек протяжкой и чтение шкалы мапы — как в AA-900716-001.
 */
export class TwoDimensionalSmoothingPage extends TwoDimensionalCellsValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит блок "Smoothing" активной панели таблицы.
   * @returns Локатор блока.
   */
  get smoothingMenu(): Locator {
    return this.editorPage.locator('.sheet-panel-header-active .sheet-panel-smoothing-menu');
  }

  /**
   * Находит кнопку типа сглаживания в блоке "Smoothing".
   * @param type Название типа ("None", "Linear").
   * @returns Локатор кнопки.
   */
  getSmoothingButton(type: string): Locator {
    return this.smoothingMenu.locator('button', { hasText: formatExactText(type) });
  }

  /**
   * Нажимает кнопку типа в блоке "Smoothing" и дожидается ответа стенда на сохранение мапы.
   * @param type Название типа сглаживания.
   * @returns Ответ стенда на сохранение мапы.
   */
  async applySmoothing(type: string): Promise<Response> {
    const prefix = `${editorData.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: editorData.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.getSmoothingButton(type));
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
  }

  /**
   * Сценарий AA-900719-001: в ECU Editor чернового профиля выбирается мапа с 2D-графиком, в таблице
   * выбираются три первые ячейки и к ним применяется "Smoothing"; значения выбранных ячеек
   * сглаживаются в таблице и на графике, ячейка за пределами выбора не меняется.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkSmoothingApplied({
    smoothingPage: page,
    expectedResult,
  }: SmoothingFixtures): Promise<void> {
    const { cells, outsideCell, smoothingType, expected } = data;
    const { map } = chartData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));

    // Шаг 2: выбрать мапу с 2D-графиком в левой секции; запомнить исходные значения и точки.
    await page.selectCaseMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkElementCount(page.chartPoints, map.pointsCount);
    await page.checkElementCount(page.valueCells, map.pointsCount);
    const before = await page.readMapScale();
    const initial = [];
    for (const index of [...cells, outsideCell])
      initial.push({
        index,
        text: ((await page.getValueCell(index).textContent()) ?? '').trim(),
        cy: (await page.readChartPoint(index)).cy,
      });
    const initialBend = getBend(cells.map((index) => before.values.at(index) ?? 0));
    // Без излома в исходных значениях проверка сглаживания прошла бы без изменения.
    await page.checkEqual(initialBend > 0, true, 'излом исходных значений выбранных ячеек');

    // Шаг 3: выбрать три первые ячейки таблицы.
    await page.selectCellRange(cells);
    await page.checkElementCount(page.selectedCells, cells.length);
    for (const index of cells)
      await page.checkClass(page.getValueCell(index), /\bsheet-map-cell-selected\b/);
    await page.checkVisibility(page.smoothingMenu);
    await page.checkClass(page.getSmoothingButton(smoothingType), data.inactiveClass);

    // Шаг 4: применить "Smoothing".
    const response = await page.applySmoothing(smoothingType);

    // 4.1 — стенд принял сохранение мапы, выбранный тип сглаживания активен.
    await page.checkEqual(
      response.ok(),
      true,
      `сохранение мапы "${map.name}" после Smoothing ${smoothingType}`,
      expected.smoothingApplied,
    );
    await page.checkAttribute(
      page.getSmoothingButton(smoothingType),
      'class',
      data.inactiveClass,
      { not: true },
      expected.smoothingApplied,
    );

    const after = await page.readMapScale();
    for (const { index, text, cy } of initial) {
      const cell = page.getValueCell(index);
      const point = page.chartPoints.nth(index);
      if (index === outsideCell) {
        // 4.1 — ячейка за пределами выбора не изменилась ни в таблице, ни на графике.
        await page.checkText(cell, formatExactText(text), expected.smoothingApplied);
        await page.checkAttribute(point, 'cy', cy, {}, expected.smoothingApplied);
        continue;
      }
      // 4.1 — выбранная ячейка показывает новое, сохранённое стендом значение; её точка сместилась.
      const savedText = (after.values.at(index) ?? Number.NaN).toFixed(after.precion);
      await page.checkEqual(
        savedText !== text,
        true,
        `значение ячейки ${index} изменилось (было ${text}, сохранено ${savedText})`,
        expected.smoothingApplied,
      );
      await page.checkText(cell, formatExactText(savedText), expected.smoothingApplied);
      await page.checkAttribute(point, 'cy', cy, { not: true }, expected.smoothingApplied);
    }

    // 4.1 — ряд выбранных ячеек стал глаже: излом уменьшился.
    const smoothedBend = getBend(cells.map((index) => after.values.at(index) ?? 0));
    await page.checkBelow(
      smoothedBend,
      initialBend,
      `излом значений выбранных ячеек после Smoothing (было ${initialBend})`,
      expected.smoothingApplied,
    );
    await page.checkElementCount(page.chartPoints, map.pointsCount, expectedResult);
  }
}
