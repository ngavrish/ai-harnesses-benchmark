import { test, type Locator, type Response } from '@playwright/test';
import { MAP_COPY_PASTE_OTHER_MAP as data } from '../testdata/mapCopyPasteOtherMap.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileEditorAccessPage } from './EcuProfileEditorAccessPage.w5.js';

type CopyPasteFixtures = Parameters<
  Parameters<typeof import('../testdata/mapCopyPasteOtherMapFixtures.js').test>[2]
>[0];

type MapSaveBody = { x?: { data?: number[] } };

/** Ячейка диапазона мапы: индексы строки и столбца и отображаемое значение. */
type RangeCell = { row: number; column: number; value: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Считает размеры диапазона ячеек: число разных строк и столбцов.
 * @param cells Индексы ячеек диапазона.
 * @returns Размер в виде "строки×столбцы".
 */
function formatRangeSize(cells: Array<{ row: number; column: number }>): string {
  const rows = new Set(cells.map((cell) => cell.row)).size;
  const columns = new Set(cells.map((cell) => cell.column)).size;
  return `${rows}×${columns}`;
}

/**
 * ECU Editor чернового профиля: копирование диапазона ячеек мапы A "Torque axis Tq to Fuel Qty (EOM0)"
 * клавишами Ctrl+C и вставка в мапу B "Torque axis Tq to Fuel Qty (EOM1)" клавишами Ctrl+V;
 * подготовка и уборка кейса AA-900735-001. Черновик, вкладка редактора, дерево мап и Cleanup —
 * как в AA-900673-001.
 */
export class MapCopyPasteOtherMapPage extends EcuProfileEditorAccessPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Выполняет вход техником A; если стенд под нагрузкой не отдал страницу за тайм-аут, повторяет вход
   * один раз (до входа на стенде ничего не меняется).
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (!(error instanceof Error) || error.name !== data.timeoutErrorName) throw error;
      await test.step(`Выполнить вход повторно после тайм-аута [ошибка=${error.message.split('\n')[0]}]`, () =>
        super.logIn());
    }
  }

  /**
   * Находит выбранные ячейки таблицы открытой мапы.
   * @returns Локатор выбранных ячеек.
   */
  get selectedCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-"].sheet-map-cell-selected');
  }

  /**
   * Открывает мапу в дереве "ECM MAPS" и дожидается первой ячейки её таблицы.
   * @param map Путь мапы в дереве и её имя.
   * @param map.name Имя мапы в заголовке.
   * @param map.path Имена узлов от корня до мапы.
   */
  async openMap(map: { name: string; path: string[] }): Promise<void> {
    await this.selectMap(map.path, map.name);
    await this.checkText(this.openedMapName, formatExactText(map.name));
    await this.waitForEditorElement(this.getCell(data.rows[0] ?? 0, data.columns[0] ?? 0));
  }

  /**
   * Читает ячейки диапазона кейса (первые две строки × первые два столбца), которые есть в таблице
   * открытой мапы.
   * @returns Ячейки диапазона по строкам с их значениями.
   */
  async readRangeCells(): Promise<RangeCell[]> {
    const cells: RangeCell[] = [];
    for (const row of data.rows)
      for (const column of data.columns) {
        const cell = this.getCell(row, column);
        if ((await cell.count()) === 0) continue;
        const value =
          await test.step(`Прочитать значение ячейки [строка=${row}, столбец=${column}]`, async () =>
            (await cell.innerText({ timeout: data.editorTimeoutMs })).trim());
        cells.push({ row, column, value });
      }
    return cells;
  }

  /**
   * Выделяет диапазон протяжкой мыши от первой до последней ячейки.
   * @param cells Ячейки диапазона по строкам.
   */
  async selectRange(cells: RangeCell[]): Promise<void> {
    const first = cells.at(0);
    const last = cells.at(-1);
    if (!first || !last) throw new Error('Диапазон кейса пуст');
    const from = this.getCell(first.row, first.column);
    const to = this.getCell(last.row, last.column);
    // Только что открытая мапа обрабатывает мышь с задержкой; повтор протяжки выбирает тот же диапазон.
    await test.step(`Выбрать ячейки протяжкой мыши [от=${from}, до=${to}]`, () =>
      expect(async () => {
        await from.hover();
        await this.editorPage.mouse.down();
        await to.hover();
        await this.editorPage.mouse.up();
        await expect(this.selectedCells).toHaveCount(cells.length, {
          timeout: data.selectionTimeoutMs,
        });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает размеры выделенного диапазона по id выделенных ячеек.
   * @returns Размер в виде "строки×столбцы".
   */
  async readSelectionSize(): Promise<string> {
    const ids =
      await test.step(`Прочитать id выделенных ячеек [локатор=${this.selectedCells}]`, () =>
        this.selectedCells.evaluateAll((cells) => cells.map((cell) => cell.id)));
    return formatRangeSize(
      ids.map((id) => {
        const match = data.cellIdPattern.exec(id);
        return { row: Number(match?.[1]), column: Number(match?.[2]) };
      }),
    );
  }

  /**
   * Вставляет скопированный диапазон в выделенные ячейки клавишами Ctrl+V.
   * @param cell Ячейка выделенного диапазона, в которой нажимаются клавиши.
   * @returns Ответ стенда на сохранение мапы.
   */
  async applyPasteKeys(cell: Locator): Promise<Response> {
    const saved = this.startEditorApiWait('POST', `${data.api.mapValue}${this.caseDraftId}/`);
    await this.press(cell, data.pasteKey);
    return saved();
  }

  /**
   * Сценарий AA-900735-001: диапазон мапы A, скопированный Ctrl+C, вставляется Ctrl+V в мапу B
   * в диапазон того же размера с теми же значениями.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCopyPastedToOtherMap({
    copyPastePage: page,
    expectedResult,
  }: CopyPasteFixtures): Promise<void> {
    const { expected } = data;

    // Перед шагом 2: значения целевого диапазона мапы B (их возвращает удаление черновика в Cleanup).
    await page.openCaseDraftInEditor();
    await page.checkElementCount(page.editStatus, 1);
    await page.openMap(data.targetMap);
    await page.readRangeCells();

    // Шаг 1: открыть мапу A; перед шагом 2 — значения исходного диапазона.
    await page.openMap(data.sourceMap);
    const source = await page.readRangeCells();
    const sourceSize = formatRangeSize(source);

    // Шаг 2: выделить диапазон мапы A и скопировать Ctrl+C.
    await page.selectRange(source);
    await page.checkEqual(await page.readSelectionSize(), sourceSize, 'выделенный диапазон мапы A');
    const sourceLast = source.at(-1) ?? { row: 0, column: 0 };
    await page.press(page.getCell(sourceLast.row, sourceLast.column), data.copyKey);

    // Шаг 3: открыть мапу B.
    await page.openMap(data.targetMap);
    const target = await page.readRangeCells();

    // Шаг 4: выделить тот же диапазон мапы B и вставить Ctrl+V; 4.1 — размеры совпадают.
    await page.selectRange(target);
    const targetLast = target.at(-1) ?? { row: 0, column: 0 };
    const response = await page.applyPasteKeys(page.getCell(targetLast.row, targetLast.column));
    await page.checkElementCount(page.selectedCells, source.length, expected.size);
    await page.checkEqual(
      await page.readSelectionSize(),
      sourceSize,
      'размер целевого диапазона',
      expected.size,
    );

    // Шаг 5: 5.1 — каждая ячейка назначения равна значению той же позиции мапы A.
    await page.checkEqual(
      response.ok(),
      true,
      `сохранение мапы ${data.targetMap.name}`,
      expected.values,
    );
    for (const cell of source)
      await page.checkText(
        page.getCell(cell.row, cell.column),
        formatExactText(cell.value),
        expected.values,
      );
    const body = response.request().postDataJSON() as MapSaveBody;
    const saved = source.map((cell) => Math.round(body.x?.data?.at(cell.column) ?? Number.NaN));
    await page.checkEqual(
      saved.join('/'),
      source.map((cell) => Math.round(Number(cell.value))).join('/'),
      'сохранённые значения диапазона мапы B',
      expectedResult,
    );
  }
}
