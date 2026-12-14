import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as editorData } from '../testdata/ecuProfileDraftEditor.js';
import { THREE_DIMENSIONAL_COPY_PASTE as data } from '../testdata/threeDimensionalCopyPaste.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalCellValueChangePage } from './ThreeDimensionalCellValueChangePage.js';

type CopyPasteFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalCopyPasteFixtures.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Формирует ключ точки вида "строка-столбец" (как в id ячейки таблицы).
 * @param point Точка мапы.
 * @returns Ключ точки.
 */
function formatPointKey(point: MapPoint): string {
  return `${point.y}-${point.x}`;
}

/**
 * Читает текст ячейки из матрицы текстов таблицы.
 * @param matrix Тексты ячеек: matrix[строка][столбец].
 * @param point Точка мапы.
 * @returns Текст ячейки (пустая строка, если ячейки нет).
 */
function readMatrixText(matrix: string[][], point: MapPoint): string {
  return matrix.at(point.y)?.at(point.x) ?? '';
}

/**
 * Заменяет тексты ячеек целевого диапазона пустой строкой, остальные оставляет как есть.
 * @param matrix Тексты ячеек: matrix[строка][столбец].
 * @param points Ячейки целевого диапазона.
 * @returns Тексты ячеек вне целевого диапазона.
 */
function formatOutsideTexts(matrix: string[][], points: MapPoint[]): string[][] {
  return matrix.map((texts, y) =>
    texts.map((text, x) => (points.some((point) => point.x === x && point.y === y) ? '' : text)),
  );
}

/**
 * Считает размер прямоугольного диапазона ячеек по их ключам "строка-столбец".
 * @param keys Ключи ячеек.
 * @returns Число строк и столбцов диапазона.
 */
function countRangeSize(keys: string[]): { rows: number; columns: number } {
  const rows = new Set<number>();
  const columns = new Set<number>();
  for (const key of keys) {
    const [row, column] = key.split('-').map(Number);
    if (row !== undefined) rows.add(row);
    if (column !== undefined) columns.add(column);
  }
  return { rows: rows.size, columns: columns.size };
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", копирование диапазона
 * ячеек клавишами Ctrl+C и вставка в другой диапазон той же мапы клавишами Ctrl+V; подготовка и уборка
 * кейса AA-900734-001. Черновой профиль, вход и выбор мапы — как в AA-900727-001.
 */
export class ThreeDimensionalCopyPastePage extends ThreeDimensionalCellValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Читает список профилей DRAFT папки Cal ID; стенд иногда отвечает HTTP 503 — чтение повторяется.
   * @returns Профили DRAFT.
   */
  override async readDraftProfiles(): Promise<Array<{ id: number; name: string }>> {
    let profiles: Array<{ id: number; name: string }> = [];
    const readOnce = super.readDraftProfiles.bind(this);
    await test.step(`Дождаться списка профилей DRAFT [профиль=${data.copyName}]`, () =>
      expect(async () => {
        profiles = await readOnce();
      }).toPass({ timeout: editorData.apiTimeoutMs }));
    return profiles;
  }

  /**
   * Находит ячейки значений таблицы мапы (без ячеек осей X и Y).
   * @returns Локатор ячеек значений.
   */
  get matrixCells(): Locator {
    return this.editorPage.locator(
      '[id^="sheet-map-cell-"]:not([id^="sheet-map-cell-x-"]):not([id^="sheet-map-cell-y-"])',
    );
  }

  /**
   * Находит выделенные ячейки значений таблицы мапы (без ячеек осей).
   * @returns Локатор выделенных ячеек.
   */
  get selectedMatrixCells(): Locator {
    return this.matrixCells.and(this.editorPage.locator('.sheet-map-cell-selected'));
  }

  /**
   * Читает тексты ячеек значений 3D-мапы в виде матрицы [строка оси Y][столбец оси X].
   * @returns Тексты ячеек.
   */
  async readCellTexts(): Promise<string[][]> {
    return test.step(`Прочитать тексты ячеек 3D-таблицы [локатор=${this.matrixCells}]`, () =>
      this.matrixCells.evaluateAll((elements) => {
        const matrix: string[][] = [];
        for (const element of elements) {
          const [row, column] = element.id.split('-').slice(-2).map(Number);
          if (row === undefined || column === undefined) continue;
          matrix[row] ??= [];
          const cells = matrix[row];
          if (cells) cells[column] = (element.textContent ?? '').trim();
        }
        return matrix;
      }));
  }

  /**
   * Читает ключи "строка-столбец" выделенных ячеек значений таблицы.
   * @returns Отсортированные ключи выделенных ячеек.
   */
  async readSelectedCellKeys(): Promise<string[]> {
    const cells = this.selectedMatrixCells;
    return test.step(`Прочитать выделенные ячейки 3D-таблицы [локатор=${cells}]`, async () =>
      (
        await cells.evaluateAll((elements) =>
          elements.map((element) => element.id.split('-').slice(-2).join('-')),
        )
      ).sort());
  }

  /**
   * Нажимает сочетание клавиш в редакторе (фокус — на выделенных ячейках таблицы).
   * @param key Сочетание клавиш.
   */
  async pressEditorKey(key: string): Promise<void> {
    const keyboard = this.editorPage.keyboard;
    await this.performAction(`Нажать клавиши в ECU Editor [клавиши=${key}]`, () =>
      keyboard.press(key),
    );
  }

  /**
   * Вставляет скопированный диапазон клавишами Ctrl+V и дожидается ответа стенда на сохранение мапы.
   * @returns Ответ стенда на сохранение мапы.
   */
  async applyCopiedRange(): Promise<Response> {
    const prefix = `${editorData.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: editorData.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.pressEditorKey(data.pasteKey);
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
  }

  /**
   * Сценарий AA-900734-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, диапазон
   * строк 1–2 столбцов 1–2 копируется клавишами Ctrl+C и вставляется клавишами Ctrl+V в диапазон строк
   * 3–4 столбцов 1–2; вставка занимает диапазон 2×2, и ячейки назначения равны скопированным.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyPaste({
    copyPastePage: page,
    expectedResult,
  }: CopyPasteFixtures): Promise<void> {
    const { sourcePoints, targetPoints, rangeSize, expected } = data;
    const { map } = plotData;

    // Шаг 1: открыть черновой профиль в ECU Editor и мапу с 3D-графиком.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    const sourceCells = sourcePoints.map((point) => page.getPointCell(point));
    const targetCells = targetPoints.map((point) => page.getPointCell(point));
    for (const cell of [...sourceCells, ...targetCells]) await page.waitFor(cell);

    // Перед шагом 2: значения ячеек обоих диапазонов.
    const initial = await page.readCellTexts();
    const sourceTexts = sourcePoints.map((point) => readMatrixText(initial, point));
    const targetTexts = targetPoints.map((point) => readMatrixText(initial, point));
    // Без отличия цели от источника проверка 4.1 прошла бы и без вставки.
    await page.checkEqual(
      targetTexts.some((text, index) => text !== sourceTexts.at(index)),
      true,
      `исходные значения цели (${targetTexts.join(', ')}) отличаются от источника (${sourceTexts.join(', ')})`,
    );

    // Шаг 2: выбрать исходный диапазон и скопировать его клавишами Ctrl+C.
    await page.selectMapCellRange([
      sourcePoints[0] ?? { x: 0, y: 0 },
      sourcePoints.at(-1) ?? { x: 0, y: 0 },
    ]);
    await page.checkDeepEqual(
      await page.readSelectedCellKeys(),
      sourcePoints.map(formatPointKey).sort(),
      'выделенные ячейки исходного диапазона',
    );
    await page.pressEditorKey(data.copyKey);

    // Шаг 3: выбрать целевой диапазон и вставить клавишами Ctrl+V.
    await page.selectMapCellRange([
      targetPoints[0] ?? { x: 0, y: 0 },
      targetPoints.at(-1) ?? { x: 0, y: 0 },
    ]);
    await page.checkDeepEqual(
      await page.readSelectedCellKeys(),
      targetPoints.map(formatPointKey).sort(),
      'выделенные ячейки целевого диапазона',
    );
    const response = await page.applyCopiedRange();
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);
    for (const [index, cell] of targetCells.entries())
      await page.checkText(cell, formatExactText(sourceTexts.at(index) ?? ''));
    const pasted = await page.readCellTexts();

    // 3.1 — целевой диапазон 2×2: выделены ровно его ячейки, вставка не вышла за его пределы.
    const selected = await page.readSelectedCellKeys();
    await page.checkDeepEqual(
      selected,
      targetPoints.map(formatPointKey).sort(),
      'ячейки целевого диапазона после вставки',
      expected.sameSize,
    );
    await page.checkDeepEqual(
      countRangeSize(selected),
      rangeSize,
      'размер целевого диапазона (строк × столбцов)',
      expected.sameSize,
    );
    await page.checkDeepEqual(
      formatOutsideTexts(pasted, targetPoints),
      formatOutsideTexts(initial, targetPoints),
      'значения ячеек вне целевого диапазона',
      expected.sameSize,
    );

    // 4.1 — каждая ячейка назначения равна скопированной ячейке в той же позиции.
    for (const [index, point] of targetPoints.entries())
      await page.checkEqual(
        readMatrixText(pasted, point),
        sourceTexts.at(index),
        `ячейка ${formatPointKey(point)} = скопированной ячейке ${formatPointKey(sourcePoints[index] ?? point)}`,
        expected.sameValues,
      );
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkDeepEqual(
      targetPoints.map((point) => readMatrixText(pasted, point)),
      sourceTexts,
      'значения целевого диапазона (строки 3–4, столбцы 1–2)',
      expectedResult,
    );
  }
}
