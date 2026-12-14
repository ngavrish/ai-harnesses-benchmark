import { test, type Locator, type Page } from '@playwright/test';
import { EXTERNAL_PASTE as data } from '../testdata/externalPaste.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { ThreeDimensionalCopyPastePage } from './ThreeDimensionalCopyPastePage.w7.js';

type ExternalPasteFixtures = Parameters<
  Parameters<typeof import('../testdata/externalPasteFixtures.js').test>[2]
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
 * Считает размер набора значений, скопированного из редактора таблиц (столбцы через Tab, строки через \n).
 * @param text Текст набора.
 * @returns Число строк и столбцов набора.
 */
function countSheetSize(text: string): { rows: number; columns: number } {
  const rows = text.split('\n');
  return { rows: rows.length, columns: Math.max(...rows.map((row) => row.split('\t').length)) };
}

/**
 * ECU Editor чернового профиля: вставка клавишами Ctrl+V в мапу "Torque to Fuel Qty (EOM0)" диапазона 2×2,
 * скопированного клавишами Ctrl+C во внешнем редакторе электронных таблиц; подготовка и уборка кейса
 * AA-900737-001. Черновой профиль, выбор мапы, выделение ячеек и вставка — как в AA-900734-001.
 */
export class ExternalPastePage extends ThreeDimensionalCopyPastePage {
  /** Вкладка внешнего редактора таблиц (открывается на шаге 1). */
  private sheetPage: Page | undefined;

  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит поле таблицы во вкладке внешнего редактора таблиц.
   * @returns Локатор поля таблицы.
   */
  get sheetInput(): Locator {
    if (!this.sheetPage) throw new Error('Вкладка редактора таблиц не открыта');
    return this.sheetPage.locator(data.sheet.selector);
  }

  /**
   * Находит заголовок строки оси Y таблицы мапы.
   * @param index Индекс строки.
   * @returns Локатор заголовка строки.
   */
  getRowHeader(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-y-${index}`);
  }

  /**
   * Находит заголовок столбца оси X таблицы мапы.
   * @param index Индекс столбца.
   * @returns Локатор заголовка столбца.
   */
  getColumnHeader(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-x-${index}`);
  }

  /**
   * Открывает внешний редактор таблиц в отдельной вкладке браузера и разрешает стенду читать системный
   * буфер обмена (вставка в ECU Editor берёт значения из него).
   */
  async openSpreadsheet(): Promise<void> {
    const context = this.page.context();
    const origin = new URL(this.page.url()).origin;
    await test.step(`Включить доступ к буферу обмена [origin=${origin}]`, () =>
      context.grantPermissions(data.clipboardPermissions, { origin }));
    this.sheetPage =
      await test.step(`Открыть вкладку редактора таблиц [поле=${data.sheet.selector}]`, async () => {
        const sheet = await context.newPage();
        await sheet.setContent(data.sheet.html);
        return sheet;
      });
  }

  /**
   * Вводит набор значений в поле таблицы, выделяет его целиком и копирует клавишами Ctrl+C.
   * @param text Набор значений (столбцы через Tab, строки через \n).
   */
  async copySpreadsheetRange(text: string): Promise<void> {
    const input = this.sheetInput;
    await this.fill(input, text);
    await this.press(input, data.selectAllKey);
    await this.press(input, data.copyKey);
  }

  /** Закрывает вкладку внешнего редактора таблиц (буфер обмена браузера сохраняет скопированное). */
  async closeSpreadsheet(): Promise<void> {
    const sheet = this.sheetPage;
    if (!sheet) return;
    await test.step(`Закрыть вкладку редактора таблиц [поле=${data.sheet.selector}]`, () =>
      sheet.close());
    this.sheetPage = undefined;
  }

  /**
   * Сценарий AA-900737-001: в редакторе таблиц вводится диапазон 2×2 со значением 15.0 и копируется
   * клавишами Ctrl+C; в ECU Editor чернового профиля в мапе "Torque to Fuel Qty (EOM0)" выбирается
   * диапазон 2×2 с верхней левой ячейкой 600 RPM / 11 и вставляется клавишами Ctrl+V; вставка занимает
   * диапазон того же размера, и каждая ячейка назначения равна 15.0.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkExternalPaste({
    externalPastePage: page,
    expectedResult,
  }: ExternalPasteFixtures): Promise<void> {
    const { sheet, axes, targetPoints, rangeSize, expected } = data;
    const { map } = plotData;

    // Шаг 1: ввести в редакторе таблиц диапазон 2×2 со значением 15.0 и скопировать его клавишами Ctrl+C.
    await page.openSpreadsheet();
    await page.copySpreadsheetRange(sheet.text);
    await page.checkValue(page.sheetInput, sheet.text);
    await page.checkDeepEqual(countSheetSize(sheet.text), rangeSize, 'размер внешнего набора');
    await page.closeSpreadsheet();

    // Шаг 2: открыть черновой профиль в ECU Editor и мапу "Torque to Fuel Qty (EOM0)".
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkText(page.getRowHeader(axes.rowIndex), formatExactText(axes.rowLabel));
    await page.checkText(page.getColumnHeader(axes.columnIndex), formatExactText(axes.columnLabel));
    const targetCells = targetPoints.map((point) => page.getPointCell(point));
    for (const cell of targetCells) await page.waitFor(cell);

    // Перед шагом 3: без отличия исходных значений от 15.0 проверка 4.1 прошла бы и без вставки.
    const initial = await page.readCellTexts();
    const initialTargetTexts = targetPoints.map((point) => readMatrixText(initial, point));
    await page.checkEqual(
      initialTargetTexts.every((text) => text !== sheet.value),
      true,
      `исходные значения цели (${initialTargetTexts.join(', ')}) отличаются от ${sheet.value}`,
    );

    // Шаг 3: выбрать целевой диапазон 2×2 и вставить клавишами Ctrl+V.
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
    for (const cell of targetCells) await page.checkText(cell, formatExactText(sheet.value));
    const pasted = await page.readCellTexts();

    // 3.1 — размер целевого диапазона равен размеру внешнего набора, вставка не вышла за его пределы.
    const selected = await page.readSelectedCellKeys();
    await page.checkDeepEqual(
      countRangeSize(selected),
      countSheetSize(sheet.text),
      'размер целевого диапазона (строк × столбцов) = размеру скопированного набора',
      expected.sameSize,
    );
    await page.checkDeepEqual(
      selected,
      targetPoints.map(formatPointKey).sort(),
      'ячейки целевого диапазона после вставки',
      expected.sameSize,
    );
    await page.checkDeepEqual(
      formatOutsideTexts(pasted, targetPoints),
      formatOutsideTexts(initial, targetPoints),
      'значения ячеек вне целевого диапазона',
      expected.sameSize,
    );

    // 4.1 — каждая из четырёх ячеек назначения равна скопированному значению 15.0.
    for (const point of targetPoints)
      await page.checkEqual(
        readMatrixText(pasted, point),
        sheet.value,
        `ячейка ${formatPointKey(point)} = ${sheet.value}`,
        expected.sameValues,
      );
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkDeepEqual(
      targetPoints.map((point) => readMatrixText(pasted, point)),
      targetPoints.map(() => sheet.value),
      'значения целевого диапазона (600 RPM / 11, 2×2)',
      expectedResult,
    );
  }
}
