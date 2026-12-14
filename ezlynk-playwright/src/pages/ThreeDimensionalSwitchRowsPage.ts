import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { THREE_DIMENSIONAL_SWITCH_ROWS as data } from '../testdata/threeDimensionalSwitchRows.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalCellValueChangePage } from './ThreeDimensionalCellValueChangePage.js';

type SwitchRowsFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalSwitchRowsFixtures.js').test>[2]
>[0];

/** Вид таблицы 3D-мапы: заголовки осей, подписи единиц и текст ячеек [строка][столбец]. */
type TableView = {
  x: string[];
  y: string[];
  units: { x: string; y: string };
  cells: string[][];
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Транспонирует матрицу: элемент [i][j] результата равен элементу [j][i] исходной матрицы.
 * @param matrix Исходная матрица.
 * @returns Транспонированная матрица.
 */
function transformTransposed(matrix: string[][]): string[][] {
  const columns = Math.max(0, ...matrix.map((row) => row.length));
  return Array.from({ length: columns }, (_, column) => matrix.map((row) => row.at(column) ?? ''));
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", кнопка
 * "Switch rows and columns" меняет местами строки и столбцы таблицы; подготовка и уборка кейса
 * AA-900732-001. Черновой профиль (копия "AAT-REAL pub 5") и открытие мапы — как в AA-900727-001.
 */
export class ThreeDimensionalSwitchRowsPage extends ThreeDimensionalCellValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Открывает исходный профиль черновика в ECU Editor (Preconditions). Стенд иногда не догружает скрипты
   * вкладки редактора и дерево мап не появляется — тогда вкладка перезагружается, как при открытии
   * черновика.
   */
  override async openProfileInEditor(): Promise<void> {
    try {
      await super.openProfileInEditor();
    } catch (error) {
      const editor = this.editorPageIfOpen;
      if (!editor) throw error;
      const path = new URL(editor.url()).pathname;
      await test.step(`Открыть заново вкладку ECU Editor [путь=${path}]`, () =>
        editor.reload({ waitUntil: 'load', timeout: plotData.editorTimeoutMs }));
      await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    }
  }

  /**
   * Находит кнопку "Switch rows and columns" в левом верхнем углу таблицы мапы (над осью Y).
   * @returns Локатор кнопки.
   */
  get switchRowsButton(): Locator {
    return this.editorPage.locator(
      `#sheet-z-container .sheet-axis-y-transponse-button[title="${data.switchButtonTitle}"]`,
    );
  }

  /**
   * Находит подпись единиц оси X (над заголовками столбцов) таблицы мапы.
   * @returns Локатор подписи.
   */
  get columnUnitsLabel(): Locator {
    return this.editorPage.locator('#sheet-z-container .sheet-axis-x-container-title');
  }

  /**
   * Находит подпись единиц оси Y (у заголовков строк) таблицы мапы.
   * @returns Локатор подписи.
   */
  get rowUnitsLabel(): Locator {
    return this.editorPage.locator('#sheet-z-container .sheet-axis-y-container-title');
  }

  /**
   * Читает вид таблицы мапы: заголовки столбцов (ось X) и строк (ось Y), подписи единиц и текст ячеек.
   * @returns Вид таблицы.
   */
  async readTableView(): Promise<TableView> {
    return this.editorPage.evaluate(() => {
      /**
       * Читает текст всех элементов по селектору.
       * @param selector CSS-селектор элементов.
       * @returns Тексты элементов без пробелов по краям.
       */
      const readTexts = (selector: string): string[] =>
        [...document.querySelectorAll(selector)].map((element) =>
          (element.textContent ?? '').trim(),
        );
      const cells: string[][] = [];
      const selector =
        '#sheet-z-container [id^="sheet-map-cell-"]:not([id^="sheet-map-cell-x-"]):not([id^="sheet-map-cell-y-"])';
      for (const element of document.querySelectorAll(selector)) {
        const [row, column] = element.id.split('-').slice(-2).map(Number);
        if (row === undefined || column === undefined) continue;
        cells[row] ??= [];
        const values = cells[row];
        if (values) values[column] = (element.textContent ?? '').trim();
      }
      return {
        x: readTexts('#sheet-z-container [id^="sheet-map-cell-x-"]'),
        y: readTexts('#sheet-z-container [id^="sheet-map-cell-y-"]'),
        units: {
          x: readTexts('#sheet-z-container .sheet-axis-x-container-title').join(' '),
          y: readTexts('#sheet-z-container .sheet-axis-y-container-title').join(' '),
        },
        cells,
      };
    });
  }

  /**
   * Запоминает вид таблицы открытой мапы до нажатия кнопки.
   * @returns Вид таблицы.
   */
  async rememberTableView(): Promise<TableView> {
    return test.step(`Запомнить вид таблицы мапы [мапа=${plotData.map.name}]`, () =>
      this.readTableView());
  }

  /**
   * Нажимает "Switch rows and columns" и дожидается, пока заголовки столбцов станут прежними
   * заголовками строк (таблица перерисована).
   * @param initial Вид таблицы до нажатия.
   * @returns Вид таблицы после нажатия.
   */
  async toggleRowsAndColumns(initial: TableView): Promise<TableView> {
    await this.click(this.switchRowsButton);
    const readView = this.readTableView.bind(this);
    return test.step(`Дождаться перестановки строк и столбцов [мапа=${plotData.map.name}]`, async () => {
      await expect
        .poll(async () => (await readView()).x, { timeout: data.switchTimeoutMs })
        .toEqual(initial.y);
      return readView();
    });
  }

  /**
   * Возвращает исходное расположение строк и столбцов: если кнопка подсвечена (режим включён),
   * нажимает её ещё раз и дожидается снятия подсветки.
   */
  async restoreRowsAndColumns(): Promise<void> {
    if (!this.editorPageIfOpen) return;
    const style = (await this.switchRowsButton.getAttribute('style').catch(() => null)) ?? '';
    if (!data.highlightStyle.test(style)) return;
    await this.click(this.switchRowsButton);
    await test.step(`Дождаться исходного расположения строк и столбцов [кнопка=${data.switchButtonTitle}]`, () =>
      expect(this.switchRowsButton).not.toHaveAttribute('style', data.highlightStyle, {
        timeout: data.switchTimeoutMs,
      }));
  }

  /**
   * Выполняет Cleanup: нажимает "Switch rows and columns" ещё раз (исходное расположение), закрывает
   * ECU Editor и удаляет черновой профиль; ошибка шага не пропускает следующие.
   */
  override async cleanUpCase(): Promise<void> {
    await cleanUpAll([() => this.restoreRowsAndColumns(), () => super.cleanUpCase()]);
  }

  /**
   * Сценарий AA-900732-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком и нажимается
   * "Switch rows and columns"; таблица транспонируется, кнопка подсвечивается.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkRowsColumnsSwitched({
    switchRowsPage: page,
    expectedResult,
  }: SwitchRowsFixtures): Promise<void> {
    const { units, axisSize, highlightStyle, expected } = data;
    const { map } = plotData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; запомнить исходный вид таблицы.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.checkVisibility(page.switchRowsButton);
    await page.checkAttribute(page.switchRowsButton, 'style', highlightStyle, { not: true });
    await page.checkText(page.columnUnitsLabel, formatExactText(units.x));
    await page.checkText(page.rowUnitsLabel, formatExactText(units.y));
    const initial = await page.rememberTableView();
    await page.checkEqual(
      initial.x.length,
      axisSize,
      'заголовков столбцов (ось X) до перестановки',
    );
    await page.checkEqual(initial.y.length, axisSize, 'заголовков строк (ось Y) до перестановки');
    await page.checkEqual(initial.cells.length, axisSize, 'строк значений до перестановки');
    // Без различий осей и несимметричной таблицы перестановка прошла бы незаметно.
    await page.checkEqual(
      JSON.stringify(initial.x) !== JSON.stringify(initial.y),
      true,
      'заголовки осей X и Y до перестановки различаются',
    );
    await page.checkEqual(
      JSON.stringify(initial.cells) !== JSON.stringify(transformTransposed(initial.cells)),
      true,
      'таблица значений до перестановки несимметрична',
    );

    // Шаг 3: нажать "Switch rows and columns".
    const switched = await page.toggleRowsAndColumns(initial);

    // 3.1 — оси X и Y поменялись местами (заголовки и подписи единиц).
    await page.checkDeepEqual(
      switched.x,
      initial.y,
      'заголовки столбцов после перестановки = прежние заголовки строк (ось Y)',
      expected.transposed,
    );
    await page.checkDeepEqual(
      switched.y,
      initial.x,
      'заголовки строк после перестановки = прежние заголовки столбцов (ось X)',
      expected.transposed,
    );
    await page.checkText(page.columnUnitsLabel, formatExactText(units.y), expected.transposed);
    await page.checkText(page.rowUnitsLabel, formatExactText(units.x), expected.transposed);

    // 3.1 — значения бывших столбцов отображаются в строках и наоборот.
    await page.checkDeepEqual(
      switched.cells,
      transformTransposed(initial.cells),
      'ячейка [строка i, столбец j] после перестановки = прежняя ячейка [строка j, столбец i]',
      expected.transposed,
    );

    // 3.1 — кнопка "Switch rows and columns" подсвечена. expectedResult — текст пункта 3.1.
    await page.checkAttribute(page.switchRowsButton, 'style', highlightStyle, {}, expectedResult);
  }
}
