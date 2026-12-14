import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_POINT_SELECTION as data } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { TwoDimensionalChartSelectionPage } from './TwoDimensionalChartSelectionPage.js';

/**
 * Точка клика по пункту дерева мап: левая часть строки. Пункт у нижнего края дерева перекрыт
 * кнопкой сворачивания панели справа, и клик по центру строки она перехватывает.
 */
const TREE_CLICK_POSITION = { x: 12, y: 8 };

type PointSelectionFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalPointSelectionFixtures.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/** Место точки на canvas 3D-графика, px от левого верхнего угла canvas. */
type CanvasPosition = { x: number; y: number };

/** Красные пиксели снимка 3D-графика: у каждой выбранной точки и вне выбранных точек. */
type SelectionMarks = { near: number[]; outside: number };

/** 3D-график, который возвращает построитель редактора (обработчик выбора назначает plotController). */
type SurfacePlot = { onSelect: ((items: MapPoint[]) => unknown) | null };

/** Окно редактора с построителем 3D-графика, буфером распознавания нажатий и журналом выбора. */
type SelectionWindow = {
  Plot?: { createPlot?: (canvasId: string, plotData: unknown, readonly: boolean) => SurfacePlot };
  pickBuffer?: { width: number; height: number; pixels: Uint8Array };
  plotSelections?: MapPoint[][];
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
 * Формирует отсортированный список точек вида "строка-столбец" для сравнения наборов без учёта порядка.
 * @param points Точки мапы.
 * @returns Отсортированные ключи точек.
 */
function formatPointKeys(points: MapPoint[]): string[] {
  return points.map(formatPointKey).sort();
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
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", выбор точек на графике
 * (одной и нескольких с Ctrl) и их выделение на графике и в таблице; подготовка и уборка кейса
 * AA-900723-001. Черновой профиль и Cleanup — как в AA-900713-001 (копия "AAT-REAL pub 5").
 */
export class ThreeDimensionalPointSelectionPage extends TwoDimensionalChartSelectionPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит canvas 3D-графика открытой мапы.
   * @returns Локатор canvas.
   */
  get plotCanvas(): Locator {
    return this.editorPage.locator(`canvas[id="${data.plotCanvasId}"]`);
  }

  /**
   * Открывает черновой профиль в ECU Editor. Стенд иногда не догружает скрипты вкладки редактора:
   * событие load не наступает, AngularJS не запускается (видны обе кнопки Exit). Тогда вкладка
   * перезагружается и редактор дожидается дерева мап заново.
   */
  override async openDraftInEditor(): Promise<void> {
    try {
      await super.openDraftInEditor();
    } catch (error) {
      const editor = this.editorPageIfOpen;
      if (!editor) throw error;
      const path = new URL(editor.url()).pathname;
      await test.step(`Открыть заново вкладку ECU Editor [путь=${path}]`, () =>
        editor.reload({ waitUntil: 'load', timeout: data.editorTimeoutMs }));
      await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
    }
  }

  /**
   * Находит ячейку таблицы значений, соответствующую точке 3D-графика.
   * @param point Точка мапы.
   * @returns Локатор ячейки.
   */
  getPointCell(point: MapPoint): Locator {
    return this.editorPage.locator(`#sheet-map-cell-${point.y}-${point.x}`);
  }

  /**
   * Начинает запись того, как 3D-график распознаёт нажатия и какие точки на нём выбраны: график рисуется
   * на canvas (WebGL), и ни точки, ни их выбор недоступны из DOM. Редактор после каждой перерисовки
   * читает буфер распознавания нажатий (у пикселя точки цвет = номера её столбца и строки) — запоминается
   * ссылка на этот буфер; обработчик выбора графика оборачивается записью в журнал. Поведение не меняется.
   */
  async startPlotSelectionRecording(): Promise<void> {
    await test.step(`Дождаться построителя 3D-графика [canvas=${data.plotCanvasId}]`, () =>
      this.editorPage.waitForFunction(
        () => typeof (window as SelectionWindow).Plot?.createPlot === 'function',
        undefined,
        { timeout: data.plotTimeoutMs },
      ));
    await test.step(`Установить запись выбора точек 3D-графика [canvas=${data.plotCanvasId}]`, () =>
      this.editorPage.evaluate((canvasId) => {
        const target = window as SelectionWindow;
        target.plotSelections = [];
        for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
          const proto = context.prototype as WebGLRenderingContext;
          const readPixels = proto.readPixels;
          proto.readPixels = function (
            this: WebGLRenderingContext,
            x: number,
            y: number,
            width: number,
            height: number,
            format: number,
            type: number,
            pixels: ArrayBufferView | null,
          ) {
            readPixels.call(this, x, y, width, height, format, type, pixels);
            const canvas = this.canvas as HTMLCanvasElement;
            if (
              canvas.id === canvasId &&
              x === 0 &&
              y === 0 &&
              width === this.drawingBufferWidth &&
              height === this.drawingBufferHeight &&
              pixels instanceof Uint8Array
            )
              target.pickBuffer = { width, height, pixels };
          } as WebGLRenderingContext['readPixels'];
        }
        const plot = target.Plot;
        const build = plot?.createPlot;
        if (!plot || !build) throw new Error('Построитель 3D-графика не найден');
        plot.createPlot = (id, plotData, readonly) => {
          const surface = build.call(plot, id, plotData, readonly);
          let handler: SurfacePlot['onSelect'] = null;
          Object.defineProperty(surface, 'onSelect', {
            configurable: true,
            /**
             * Возвращает обработчик выбора, назначенный редактором.
             * @returns Обработчик выбора.
             */
            get: () => handler,
            /**
             * Назначает обработчик выбора редактора, обёрнутый записью выбранных точек в журнал.
             * @param next Обработчик выбора редактора.
             */
            set: (next: SurfacePlot['onSelect']) => {
              handler = next
                ? (items) => {
                    target.plotSelections?.push(items.map((item) => ({ x: item.x, y: item.y })));
                    return next(items);
                  }
                : null;
            },
          });
          return surface;
        };
      }, data.plotCanvasId));
  }

  /**
   * Выбирает 3D-мапу кейса в левой секции по пути в дереве "ECM MAPS" и дожидается её 3D-графика.
   */
  async selectThreeDimensionalMap(): Promise<void> {
    const { map } = data;
    await this.expandMapRoot();
    let node = this.mapRoot;
    const ancestors: Locator[] = [];
    for (const [index, name] of map.path.entries()) {
      node = this.getTreeChild(node, name);
      if (index < map.path.length - 1) {
        await this.expandTreeNode(node, name);
        ancestors.push(node);
      }
    }
    const header = this.openedMapName.filter({ hasText: formatExactText(map.name) });
    const title = node.locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${map.name}]`, () =>
      expect(async () => {
        // Запоздалый клик раскрытия мог свернуть группу пути: она раскрывается заново.
        for (const ancestor of ancestors) await this.expandCollapsedGroup(ancestor);
        if (!(await header.isVisible()))
          await title.click({ timeout: data.treeClickTimeoutMs, position: TREE_CLICK_POSITION });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.waitForEditorElement(this.plotCanvas);
  }

  /**
   * Считает точки, которые 3D-график распознаёт при нажатии (разные цвета точек в буфере распознавания).
   * @returns Число точек.
   */
  async countPickablePoints(): Promise<number> {
    return this.editorPage.evaluate((alpha) => {
      const buffer = (window as SelectionWindow).pickBuffer;
      if (!buffer) return 0;
      const keys = new Set<number>();
      for (let index = 0; index < buffer.pixels.length; index += 4)
        if (buffer.pixels[index + 3] === alpha)
          keys.add(((buffer.pixels[index] ?? 0) << 8) | (buffer.pixels[index + 1] ?? 0));
      return keys.size;
    }, data.pickPointAlpha);
  }

  /**
   * Дожидается, пока 3D-график будет распознавать нажатие на каждую точку мапы.
   */
  async waitForPickablePoints(): Promise<void> {
    const countPoints = this.countPickablePoints.bind(this);
    await test.step(`Дождаться распознавания точек 3D-графика [точек=${data.map.pointsCount}]`, () =>
      expect.poll(countPoints, { timeout: data.plotTimeoutMs }).toBe(data.map.pointsCount));
    // Свежеоткрытый редактор ещё догружает данные: нажатие в это время обрабатывается с опозданием.
    const path = new URL(this.editorPage.url()).pathname;
    await test.step(`Дождаться окончания загрузки ECU Editor [путь=${path}]`, () =>
      this.editorPage.waitForLoadState('networkidle', { timeout: data.editorTimeoutMs }));
  }

  /**
   * Дожидается, пока в таблице будет выделено указанное число ячеек: выбор на графике передаётся
   * в таблицу асинхронно, а занятый загрузкой редактор обновляет её с задержкой.
   * @param count Ожидаемое число выделенных ячеек.
   */
  async waitForSelectedCells(count: number): Promise<void> {
    await test.step(`Дождаться выделения ячеек таблицы [ячеек=${count}]`, () =>
      expect(this.selectedCells).toHaveCount(count, { timeout: data.tableSyncTimeoutMs }));
  }

  /**
   * Находит место точки на 3D-графике: пиксель её области в буфере распознавания нажатий, ближайший
   * к центру области (строки буфера идут снизу вверх).
   * @param point Точка мапы.
   * @returns Место точки на canvas.
   */
  async readPointPosition(point: MapPoint): Promise<CanvasPosition> {
    const key = formatPointKey(point);
    const position = await test.step(`Прочитать место точки на 3D-графике [точка=${key}]`, () =>
      this.editorPage.evaluate(
        ({ target, alpha }) => {
          const buffer = (window as SelectionWindow).pickBuffer;
          if (!buffer) return null;
          const area: CanvasPosition[] = [];
          for (let row = 0; row < buffer.height; row += 1)
            for (let column = 0; column < buffer.width; column += 1) {
              const index = (row * buffer.width + column) * 4;
              if (
                buffer.pixels[index + 3] === alpha &&
                buffer.pixels[index] === target.x &&
                buffer.pixels[index + 1] === target.y
              )
                area.push({ x: column, y: buffer.height - row });
            }
          if (area.length === 0) return null;
          const centerX = area.reduce((sum, pixel) => sum + pixel.x, 0) / area.length;
          const centerY = area.reduce((sum, pixel) => sum + pixel.y, 0) / area.length;
          area.sort(
            (a, b) =>
              Math.hypot(a.x - centerX, a.y - centerY) - Math.hypot(b.x - centerX, b.y - centerY),
          );
          return area.at(0) ?? null;
        },
        { target: point, alpha: data.pickPointAlpha },
      ));
    if (!position) throw new Error(`Точка ${key} не найдена на 3D-графике`);
    return position;
  }

  /**
   * Нажимает точку на 3D-графике (с зажатыми клавишами, если они заданы).
   * @param point Точка мапы.
   * @param position Место точки на canvas.
   * @param keys Клавиши-модификаторы.
   */
  async clickPlotPoint(
    point: MapPoint,
    position: CanvasPosition,
    keys: Array<typeof data.multiSelectKey>,
  ): Promise<void> {
    const key = formatPointKey(point);
    const modifiers = keys.length > 0 ? keys.join('+') : 'нет';
    await this.performAction(
      `Нажать точку 3D-графика [точка=${key}, клавиши=${modifiers}]`,
      () => this.plotCanvas.click({ position, modifiers: keys }),
      true,
    );
  }

  /**
   * Читает точки, выбранные на 3D-графике, дождавшись, пока их станет указанное число.
   * @param count Ожидаемое число выбранных точек.
   * @returns Выбранные точки.
   */
  async readPlotSelection(count: number): Promise<MapPoint[]> {
    /**
     * Читает последний выбор 3D-графика из журнала.
     * @returns Выбранные точки.
     */
    const readLast = (): Promise<MapPoint[]> =>
      this.editorPage.evaluate(() => (window as SelectionWindow).plotSelections?.at(-1) ?? []);
    return test.step(`Прочитать точки, выбранные на 3D-графике [точек=${count}]`, async () => {
      await expect
        .poll(async () => (await readLast()).length, { timeout: data.selectTimeoutMs })
        .toBe(count);
      return readLast();
    });
  }

  /**
   * Считает красные пиксели (цвет выбранной точки) на снимке 3D-графика: в окрестности каждого из мест
   * и вне всех этих окрестностей. Снимок декодируется в браузере (в проекте нет PNG-декодера).
   * @param positions Места выбранных точек на canvas.
   * @returns Число красных пикселей у каждой точки и вне точек.
   */
  async countSelectionMarks(positions: CanvasPosition[]): Promise<SelectionMarks> {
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
            const spot = spots.findIndex(
              (place) => Math.abs(place.x - x) <= radius && Math.abs(place.y - y) <= radius,
            );
            if (spot < 0) outside += 1;
            else near[spot] = (near[spot] ?? 0) + 1;
          }
        return { near, outside };
      },
      { png: image, spots: positions, color: data.selectedColor, radius: data.markRadiusPx },
    );
  }

  /**
   * Дожидается, пока на снимке 3D-графика каждая выбранная точка станет красной, и читает красные пиксели.
   * @param positions Места выбранных точек на canvas.
   * @returns Число красных пикселей у каждой точки и вне точек.
   */
  async readSelectionMarks(positions: CanvasPosition[]): Promise<SelectionMarks> {
    const countMarks = this.countSelectionMarks.bind(this);
    return test.step(`Прочитать выделение точек на снимке 3D-графика [точек=${positions.length}]`, async () => {
      await expect
        .poll(async () => Math.min(...(await countMarks(positions)).near), {
          timeout: data.selectTimeoutMs,
        })
        .toBeGreaterThanOrEqual(data.minRedPixelsPerPoint);
      return countMarks(positions);
    });
  }

  /**
   * Проверяет, что выбраны ровно указанные точки: на 3D-графике (состояние выбора графика и красные
   * точки на снимке только в их местах) и в таблице (выделены ровно соответствующие ячейки).
   * @param points Выбранные точки.
   * @param positions Места этих точек на canvas.
   * @param expected Пункт Expected results.
   */
  async checkPlotPointsSelected(
    points: MapPoint[],
    positions: CanvasPosition[],
    expected: string,
  ): Promise<void> {
    const selection = await this.readPlotSelection(points.length);
    await this.checkDeepEqual(
      formatPointKeys(selection),
      formatPointKeys(points),
      'точки (строка-столбец), выбранные на 3D-графике',
      expected,
    );
    const marks = await this.readSelectionMarks(positions);
    for (const [index, point] of points.entries())
      await this.checkMinimum(
        marks.near.at(index) ?? 0,
        data.minRedPixelsPerPoint,
        `красных пикселей у точки ${formatPointKey(point)} на 3D-графике`,
        expected,
      );
    await this.checkEqual(
      marks.outside,
      0,
      'красных пикселей вне выбранных точек 3D-графика',
      expected,
    );
    await this.waitForSelectedCells(points.length);
    await this.checkElementCount(this.selectedCells, points.length, expected);
    for (const point of points)
      await this.checkClass(this.getPointCell(point), /\bsheet-map-cell-selected\b/, expected);
  }

  /**
   * Сценарий AA-900723-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, на графике
   * выбирается одна точка, затем ещё две с клавишей Ctrl; точки выделены на графике и в таблице.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkPointSelection({
    pointSelectionPage: page,
    expectedResult,
  }: PointSelectionFixtures): Promise<void> {
    const { map, firstPoint, extraPoints, multiSelectKey, expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(page.caseCopyName));
    await page.startPlotSelectionRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; до шага 3 точек не выбрано.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkElementCount(page.selectedCells, 0);
    await page.checkEqual(
      (await page.countSelectionMarks([])).outside,
      0,
      'красных пикселей на 3D-графике до выбора точек',
    );

    // Шаг 3: выбрать на графике одну точку; 3.1 — точка выбрана на графике и в таблице.
    const firstPosition = await page.readPointPosition(firstPoint);
    await page.clickPlotPoint(firstPoint, firstPosition, []);
    await page.checkPlotPointsSelected([firstPoint], [firstPosition], expected.singlePoint);

    // Шаг 4: выбрать ещё две точки с зажатой Ctrl; 4.1 — выбраны все три на графике и в таблице.
    const positions = [firstPosition];
    for (const point of extraPoints) {
      const position = await page.readPointPosition(point);
      await page.clickPlotPoint(point, position, [multiSelectKey]);
      positions.push(position);
    }
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkPlotPointsSelected([firstPoint, ...extraPoints], positions, expectedResult);
  }
}
