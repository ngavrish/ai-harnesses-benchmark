import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as editorData } from '../testdata/ecuProfileDraftEditor.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { THREE_DIMENSIONAL_SMOOTHING as data } from '../testdata/threeDimensionalSmoothing.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalFormulaPage } from './ThreeDimensionalFormulaPage.js';

type SmoothingFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalSmoothingFixtures.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/** Центр точки на изображении 3D-графика (по буферу распознавания нажатий) и число её пикселей. */
type PointCenter = { x: number; y: number; pixels: number };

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
 * Заменяет значения выбранных точек мапы нулями, остальные оставляет как есть: так сравниваются
 * значения мапы вне выбранных ячеек.
 * @param z Значения мапы: z[строка][столбец].
 * @param points Выбранные точки.
 * @returns Значения мапы без выбранных точек.
 */
function maskPointValues(z: number[][], points: MapPoint[]): number[][] {
  return z.map((values, y) =>
    values.map((current, x) =>
      points.some((point) => point.x === x && point.y === y) ? 0 : current,
    ),
  );
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", применение "Smoothing"
 * к нескольким выбранным ячейкам строки; подготовка и уборка кейса AA-900731-001. Черновой профиль,
 * выбор ячеек протяжкой, запись команд графика и центры точек — как в AA-900729-001.
 */
export class ThreeDimensionalSmoothingPage extends ThreeDimensionalFormulaPage {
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
   * Дожидается, пока 3D-график перерисуется: наибольшее смещение точек строки не меньше порога.
   * @param points Точки мапы.
   * @param initial Исходные центры точек (в том же порядке).
   * @returns Смещения центров точек, px.
   */
  async waitForSmoothingShifts(points: MapPoint[], initial: PointCenter[]): Promise<number[]> {
    const countShifts = this.countPointShifts.bind(this);
    return test.step(`Дождаться перерисовки точек 3D-графика [точек=${points.length}]`, async () => {
      await expect
        .poll(async () => Math.max(...(await countShifts(points, initial))), {
          timeout: plotData.selectTimeoutMs,
        })
        .toBeGreaterThanOrEqual(data.maxPointShiftPx);
      return countShifts(points, initial);
    });
  }

  /**
   * Сценарий AA-900731-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, выделяются
   * ячейки строки 600 RPM в столбцах 11–74 и к ним применяется "Smoothing" (тип "Linear"); значения
   * выбранных ячеек сглаживаются в таблице и на графике, остальные значения мапы не меняются.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkSmoothingApplied({
    smoothingPage: page,
    expectedResult,
  }: SmoothingFixtures): Promise<void> {
    const { row, columns, outsideColumns, smoothingType, expected } = data;
    const { map } = plotData;
    const points = columns.map((column) => ({ x: column.x, y: row.y }));

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    const cells = points.map((point) => page.getPointCell(point));
    const outsideCells = outsideColumns.map((x) => page.getPointCell({ x, y: row.y }));
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startAxisChangeRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; запомнить исходные значения и места точек.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkText(page.getRowHeader(row.y), formatExactText(row.label));
    for (const column of columns)
      await page.checkText(page.getColumnHeader(column.x), formatExactText(column.label));
    const initialTexts: string[] = [];
    for (const cell of cells) initialTexts.push(((await cell.textContent()) ?? '').trim());
    const outsideTexts: string[] = [];
    for (const cell of outsideCells) outsideTexts.push(((await cell.textContent()) ?? '').trim());
    const initialPlot = await page.readPlotCreateData();
    const initialValues = points.map((point) => initialPlot.z.at(point.y)?.at(point.x) ?? 0);
    const initialBend = getBend(initialValues);
    // Без излома в исходных значениях проверка сглаживания прошла бы без изменения.
    await page.checkEqual(initialBend > 0, true, `излом исходных значений строки ${row.label}`);
    const initialCenters: PointCenter[] = [];
    for (const point of points) initialCenters.push(await page.readPointCenter(point));
    await page.checkMinimum(
      Math.min(...initialCenters.map((center) => center.pixels)),
      1,
      `пикселей каждой точки строки ${row.label} на 3D-графике до Smoothing`,
    );

    // Шаг 3: выбрать ячейки строки 600 RPM в столбцах 11–74.
    await page.selectMapCellRange(points);
    for (const cell of cells) await page.checkClass(cell, /\bsheet-map-cell-selected\b/);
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

    // 4.1 — каждая выбранная ячейка изменилась и показывает значение перестроенного 3D-графика.
    const updated = await page.readPlotUpdate();
    const smoothedValues = points.map((point) => updated.z.at(point.y)?.at(point.x) ?? Number.NaN);
    for (const [index, cell] of cells.entries()) {
      const text = (smoothedValues.at(index) ?? Number.NaN).toFixed(data.precision);
      const label = `${row.label}/${columns.at(index)?.label ?? ''}`;
      await page.checkEqual(
        text !== initialTexts.at(index),
        true,
        `значение ячейки ${label} изменилось (было ${initialTexts.at(index) ?? ''}, стало ${text})`,
        expected.smoothingApplied,
      );
      await page.checkText(cell, formatExactText(text), expected.smoothingApplied);
    }

    // 4.1 — ряд выбранных ячеек стал глаже: излом уменьшился.
    await page.checkBelow(
      getBend(smoothedValues),
      initialBend,
      `излом значений строки ${row.label} после Smoothing (было ${initialBend})`,
      expected.smoothingApplied,
    );

    // 4.1 — ячейки вне выбора, остальные значения мапы и оси не изменились.
    for (const [index, cell] of outsideCells.entries())
      await page.checkText(
        cell,
        formatExactText(outsideTexts.at(index) ?? ''),
        expected.smoothingApplied,
      );
    await page.checkDeepEqual(
      maskPointValues(updated.z, points),
      maskPointValues(initialPlot.z, points),
      'значения мапы вне выбранных ячеек на 3D-графике',
      expected.smoothingApplied,
    );
    await page.checkDeepEqual(
      { x: updated.x, y: updated.y },
      { x: initialPlot.x, y: initialPlot.y },
      'значения осей на 3D-графике',
      expected.smoothingApplied,
    );

    // 4.1 — изображение графика: точки строки сместились.
    const shifts = await page.waitForSmoothingShifts(points, initialCenters);
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkMinimum(
      Math.max(...shifts),
      data.maxPointShiftPx,
      `наибольшее смещение точек строки ${row.label} на 3D-графике, px`,
      expectedResult,
    );
  }
}
