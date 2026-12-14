import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { THREE_DIMENSIONAL_TABLE_SELECTION as data } from '../testdata/threeDimensionalTableSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalPointSelectionPage } from './ThreeDimensionalPointSelectionPage.js';

type TableSelectionFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalTableSelectionFixtures.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/** Место точки на canvas 3D-графика, px от левого верхнего угла canvas. */
type CanvasPosition = { x: number; y: number };

/** Красные пиксели снимка 3D-графика: у каждой выбранной точки и вне выбранных точек. */
type SelectionMarks = { near: number[]; outside: number };

/** 3D-график, который возвращает построитель редактора: выбор точек по команде таблицы. */
type SurfacePlot = { select?: (items: MapPoint[]) => unknown };

/** Окно редактора с построителем 3D-графика и журналом выбора, переданного графику таблицей. */
type SelectionWindow = {
  Plot?: { createPlot?: (canvasId: string, plotData: unknown, readonly: boolean) => SurfacePlot };
  plotSelectCalls?: MapPoint[][];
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
 * Формирует ключ точки вида "строка-столбец" (как в id ячейки таблицы).
 * @param point Точка мапы.
 * @returns Ключ точки.
 */
function formatPointKey(point: MapPoint): string {
  return `${point.y}-${point.x}`;
}

/**
 * Формирует отсортированный список точек вида "строка-столбец" для сравнения наборов без учёта порядка.
 * @param points Точки мапы.
 * @returns Отсортированные ключи точек.
 */
function formatPointKeys(points: MapPoint[]): string[] {
  return points.map(formatPointKey).sort();
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", выбор одной ячейки
 * и ячеек строки 600 RPM в столбцах 11–74 в таблице и их выделение в таблице и на 3D-графике; подготовка
 * и уборка кейса AA-900724-001. Черновой профиль, выбор мапы и чтение 3D-графика — как в AA-900723-001.
 */
export class ThreeDimensionalTableSelectionPage extends ThreeDimensionalPointSelectionPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит заголовок столбца таблицы (ось X).
   * @param index Индекс столбца.
   * @returns Локатор заголовка.
   */
  getColumnHeader(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-x-${index}`);
  }

  /**
   * Находит заголовок строки таблицы (ось Y).
   * @param index Индекс строки.
   * @returns Локатор заголовка.
   */
  getRowHeader(index: number): Locator {
    return this.editorPage.locator(`#sheet-map-cell-y-${index}`);
  }

  /**
   * Начинает запись выбора на 3D-графике: к записи AA-900723-001 (буфер распознавания точек, выбор
   * нажатием на графике) добавляется журнал команд выбора, которые таблица передаёт графику.
   * Поведение графика не меняется.
   */
  async startTableSelectionRecording(): Promise<void> {
    await this.startPlotSelectionRecording();
    await test.step(`Установить запись выбора, переданного 3D-графику [canvas=${plotData.plotCanvasId}]`, () =>
      this.editorPage.evaluate(() => {
        const target = window as SelectionWindow;
        target.plotSelectCalls = [];
        const plot = target.Plot;
        const build = plot?.createPlot;
        if (!plot || !build) throw new Error('Построитель 3D-графика не найден');
        plot.createPlot = (id, options, readonly) => {
          const surface = build.call(plot, id, options, readonly);
          const select = surface.select;
          if (select)
            surface.select = (items) => {
              target.plotSelectCalls?.push(items.map((item) => ({ x: item.x, y: item.y })));
              return select.call(surface, items);
            };
          return surface;
        };
      }));
  }

  /**
   * Выбирает ячейки таблицы протяжкой мыши: нажатие на первой, проход по следующим, отпускание на последней.
   * @param points Точки мапы (ячейки) по порядку.
   */
  async selectMapCellRange(points: MapPoint[]): Promise<void> {
    const cells = points.map((point) => this.getPointCell(point));
    const mouse = this.editorPage.mouse;
    await this.performAction(
      `Выбрать ячейки таблицы протяжкой мыши [ячейки=${points.map(formatPointKey).join(',')}]`,
      async () => {
        const [first, ...rest] = cells;
        await first?.hover();
        await mouse.down();
        for (const cell of rest) await cell.hover();
        await mouse.up();
      },
      true,
    );
  }

  /**
   * Читает точки последней команды выбора, переданной 3D-графику, дождавшись, пока их станет указанное число.
   * @param count Ожидаемое число точек.
   * @returns Точки, выбранные на графике.
   */
  async readGraphSelection(count: number): Promise<MapPoint[]> {
    const readLast = this.readLastGraphSelection.bind(this);
    return test.step(`Прочитать точки, выбранные на 3D-графике из таблицы [точек=${count}]`, async () => {
      await expect
        .poll(async () => (await readLast()).length, { timeout: plotData.selectTimeoutMs })
        .toBe(count);
      return readLast();
    });
  }

  /**
   * Читает последнюю команду выбора 3D-графика из журнала.
   * @returns Выбранные точки.
   */
  async readLastGraphSelection(): Promise<MapPoint[]> {
    return this.editorPage.evaluate(
      () => (window as SelectionWindow).plotSelectCalls?.at(-1) ?? [],
    );
  }

  /**
   * Считает красные пиксели (цвет выбранной точки) на снимке 3D-графика: каждый пиксель относится
   * к ближайшему из мест в пределах радиуса (соседние точки строки стоят ближе радиуса), иначе — вне мест.
   * @param positions Места выбранных точек на canvas.
   * @returns Число красных пикселей у каждой точки и вне точек.
   */
  override async countSelectionMarks(positions: CanvasPosition[]): Promise<SelectionMarks> {
    const image = (await this.plotCanvas.screenshot()).toString('base64');
    return this.editorPage.evaluate(
      async ({ png, spots, color, radius }) => {
        const picture = new Image();
        picture.src = `data:image/png;base64,${png}`;
        await picture.decode();
        const canvas = document.createElement('canvas');
        canvas.width = picture.width;
        canvas.height = picture.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('2D-контекст недоступен');
        context.drawImage(picture, 0, 0);
        const { width, height } = canvas;
        const pixels = context.getImageData(0, 0, width, height).data;
        const near = spots.map(() => 0);
        let outside = 0;
        for (let y = 0; y < height; y += 1)
          for (let x = 0; x < width; x += 1) {
            const index = (y * width + x) * 4;
            if (
              (pixels[index] ?? 0) <= color.minRed ||
              (pixels[index + 1] ?? 255) >= color.maxGreen ||
              (pixels[index + 2] ?? 255) >= color.maxBlue
            )
              continue;
            let nearest = -1;
            let distance = Number.POSITIVE_INFINITY;
            for (const [spot, place] of spots.entries()) {
              const gap = Math.hypot(place.x - x, place.y - y);
              if (gap < distance) {
                distance = gap;
                nearest = spot;
              }
            }
            if (nearest < 0 || distance > radius) outside += 1;
            else near[nearest] = (near[nearest] ?? 0) + 1;
          }
        return { near, outside };
      },
      {
        png: image,
        spots: positions,
        color: plotData.selectedColor,
        radius: data.nearestMarkRadiusPx,
      },
    );
  }

  /**
   * Проверяет, что выбраны ровно указанные ячейки: в таблице (выделены ровно эти ячейки) и на 3D-графике
   * (график получил выбор ровно этих точек, на снимке красные точки только в их местах).
   * @param points Выбранные ячейки (точки мапы).
   * @param expected Пункт Expected results.
   */
  async checkCellsSelected(points: MapPoint[], expected: string): Promise<void> {
    await this.waitForSelectedCells(points.length);
    await this.checkElementCount(this.selectedCells, points.length, expected);
    for (const point of points)
      await this.checkClass(this.getPointCell(point), /\bsheet-map-cell-selected\b/, expected);
    const selection = await this.readGraphSelection(points.length);
    await this.checkDeepEqual(
      formatPointKeys(selection),
      formatPointKeys(points),
      'точки (строка-столбец), выбранные на 3D-графике',
      expected,
    );
    const positions: CanvasPosition[] = [];
    for (const point of points) positions.push(await this.readPointPosition(point));
    const marks = await this.readSelectionMarks(positions);
    for (const [index, point] of points.entries())
      await this.checkMinimum(
        marks.near.at(index) ?? 0,
        plotData.minRedPixelsPerPoint,
        `красных пикселей у точки ${formatPointKey(point)} на 3D-графике`,
        expected,
      );
    await this.checkEqual(
      marks.outside,
      0,
      'красных пикселей вне выбранных точек 3D-графика',
      expected,
    );
  }

  /**
   * Сценарий AA-900724-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, в таблице
   * выбирается одна ячейка, затем ячейки строки 600 RPM в столбцах 11–74; ячейки выделены в таблице
   * и на графике.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkTableCellSelection({
    tableSelectionPage: page,
    expectedResult,
  }: TableSelectionFixtures): Promise<void> {
    const { singleCell, rpmRow, torqueColumns, expected } = data;
    const { map } = plotData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startTableSelectionRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; до шага 3 ничего не выбрано.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkElementCount(page.selectedCells, 0);
    await page.checkEqual(
      (await page.countSelectionMarks([])).outside,
      0,
      'красных пикселей на 3D-графике до выбора ячеек',
    );

    // Шаг 3: выбрать в таблице одну ячейку; 3.1 — ячейка выбрана в таблице и на графике.
    await page.click(page.getPointCell(singleCell));
    await page.checkCellsSelected([singleCell], expected.singleCell);

    // Шаг 4: выбрать ячейки строки 600 RPM в столбцах 11–74; 4.1 — выбраны в таблице и на графике.
    await page.checkText(page.getRowHeader(rpmRow.index), formatExactText(rpmRow.label));
    for (const column of torqueColumns)
      await page.checkText(page.getColumnHeader(column.index), formatExactText(column.label));
    const rowCells = torqueColumns.map((column) => ({ x: column.index, y: rpmRow.index }));
    await page.selectMapCellRange(rowCells);
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkCellsSelected(rowCells, expectedResult);
  }
}
