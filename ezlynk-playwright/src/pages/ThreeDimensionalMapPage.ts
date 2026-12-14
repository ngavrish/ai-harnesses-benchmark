import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_MAP as data } from '../testdata/threeDimensionalMap.js';
import { expect } from '../ui/failureEvidence.js';
import { TwoDimensionalMapsPage } from './TwoDimensionalMapsPage.js';

type ThreeDimensionalMapFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalMapFixtures.js').test>[2]
>[0];

/** Ось 3D-мапы в данных конфигурации профиля. */
type MapAxis = { data: number[]; precion: number; units: string };

/** Данные 3D-мапы из конфигурации профиля (GET /api/ECUMapDataValue/<profileId>/<catalogId>). */
type ThreeDimensionalMapBody = {
  type: string;
  min: number;
  max: number;
  precion: number;
  x: MapAxis;
  y: MapAxis;
  z: { data: number[][]; units: string };
};

/** Данные, по которым редактор построил 3D-график (аргумент построителя графика). */
type PlotBuild = {
  canvasId: string;
  x: number[];
  y: number[];
  z: number[][];
  min: number;
  max: number;
  units: string[];
};

/** Окно редактора с построителем 3D-графика и журналом построений. */
type PlotWindow = {
  Plot?: { createPlot?: (canvasId: string, plotData: PlotSource, readonly: boolean) => unknown };
  plotBuilds?: PlotBuild[];
};

/** Аргумент построителя 3D-графика редактора. */
type PlotSource = Omit<PlotBuild, 'canvasId'>;

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Считает наибольшее расхождение двух числовых рядов одинаковой длины (NaN, если длины разные).
 * @param actual Значения на экране.
 * @param expected Значения из конфигурации профиля.
 * @returns Наибольшее абсолютное расхождение.
 */
function countMaxDeviation(actual: number[], expected: number[]): number {
  if (actual.length !== expected.length) return Number.NaN;
  return Math.max(
    0,
    ...actual.map((value, index) => Math.abs(value - (expected.at(index) ?? NaN))),
  );
}

/**
 * Считает половину шага отображения значения с заданным числом знаков после запятой.
 * @param precision Число знаков после запятой.
 * @returns Допуск сравнения значения на экране с данными профиля.
 */
function countDisplayTolerance(precision: number): number {
  return 0.5 * 10 ** -precision + 1e-6;
}

/**
 * ECU Editor профиля "AAT-REAL ECMTCM 1": мапа с 3D-графиком "Torque to Fuel Qty (EOM0)" — таблица
 * значений (оси X/Y и ячейки) и 3D-график сверяются с данными конфигурации профиля; подготовка и уборка
 * кейса AA-900720-001.
 */
export class ThreeDimensionalMapPage extends TwoDimensionalMapsPage {
  /**
   * Возвращает имя профиля кейса.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return data.profileName;
  }

  /**
   * Находит ячейки заголовков оси Y открытой мапы.
   * @returns Локатор заголовков оси Y.
   */
  get rowAxisCells(): Locator {
    return this.editorPage.locator('[id^="sheet-map-cell-y-"]');
  }

  /**
   * Находит ячейки значений открытой 3D-мапы (id вида sheet-map-cell-<строка>-<столбец>).
   * @returns Локатор ячеек значений.
   */
  get matrixCells(): Locator {
    return this.editorPage.locator(
      '[id^="sheet-map-cell-"]:not([id^="sheet-map-cell-x-"]):not([id^="sheet-map-cell-y-"])',
    );
  }

  /**
   * Находит canvas 3D-графика открытой мапы.
   * @returns Локатор canvas.
   */
  get plotCanvas(): Locator {
    return this.editorPage.locator(`canvas[id="${data.plotCanvasId}"]`);
  }

  /**
   * Начинает запись данных, которые редактор передаёт построителю 3D-графика: график рисуется на canvas
   * (WebGL), и его точки нельзя прочитать из DOM. Построитель вызывается без изменений.
   */
  async startPlotRecording(): Promise<void> {
    await test.step(`Дождаться построителя 3D-графика [canvas=${data.plotCanvasId}]`, () =>
      this.editorPage.waitForFunction(
        () => typeof (window as PlotWindow).Plot?.createPlot === 'function',
        undefined,
        { timeout: data.editorTimeoutMs },
      ));
    await test.step(`Установить запись построений 3D-графика [canvas=${data.plotCanvasId}]`, () =>
      this.editorPage.evaluate(() => {
        const target = window as PlotWindow;
        const plot = target.Plot;
        const build = plot?.createPlot;
        if (!plot || !build) throw new Error('Построитель 3D-графика не найден');
        target.plotBuilds = [];
        plot.createPlot = (canvasId, plotData, readonly) => {
          target.plotBuilds?.push({
            canvasId,
            x: [...plotData.x],
            y: [...plotData.y],
            z: plotData.z.map((row) => [...row]),
            min: plotData.min,
            max: plotData.max,
            units: [...plotData.units],
          });
          return build.call(plot, canvasId, plotData, readonly);
        };
      }));
  }

  /**
   * Читает журнал построений 3D-графика во вкладке редактора.
   * @returns Записанные построения графика.
   */
  async readPlotBuilds(): Promise<PlotBuild[]> {
    return this.editorPage.evaluate(() => (window as PlotWindow).plotBuilds ?? []);
  }

  /**
   * Читает данные последнего построения 3D-графика открытой мапы, дождавшись построения.
   * @returns Данные построения графика.
   */
  async readPlotBuild(): Promise<PlotBuild> {
    const readBuilds = this.readPlotBuilds.bind(this);
    return test.step(`Прочитать данные построения 3D-графика [canvas=${data.plotCanvasId}]`, async () => {
      await expect
        .poll(async () => (await readBuilds()).length, { timeout: data.plotTimeoutMs })
        .toBeGreaterThan(0);
      const build = (await readBuilds()).at(-1);
      if (!build) throw new Error('3D-график не построен');
      return build;
    });
  }

  /**
   * Читает числа из ячеек значений 3D-мапы в виде матрицы [строка оси Y][столбец оси X].
   * @returns Матрица чисел ячеек (NaN для нечислового текста).
   */
  async readCellMatrix(): Promise<number[][]> {
    return test.step(`Прочитать значения ячеек 3D-таблицы [локатор=${this.matrixCells}]`, () =>
      this.matrixCells.evaluateAll((elements) => {
        const matrix: number[][] = [];
        for (const element of elements) {
          const [row, column] = element.id.split('-').slice(-2).map(Number);
          if (row === undefined || column === undefined) continue;
          matrix[row] ??= [];
          const cells = matrix[row];
          if (cells) cells[column] = Number((element.textContent ?? '').trim() || Number.NaN);
        }
        return matrix;
      }));
  }

  /**
   * Считает число разных цветов на снимке canvas 3D-графика: у отрисованного графика их сотни,
   * у пустого canvas — один-два. Снимок декодируется в браузере (в проекте нет PNG-декодера).
   * @returns Число разных цветов снимка.
   */
  async countPlotColors(): Promise<number> {
    return test.step(`Прочитать цвета снимка 3D-графика [canvas=${data.plotCanvasId}]`, async () => {
      const image = (await this.plotCanvas.screenshot()).toString('base64');
      return this.editorPage.evaluate(async (png) => {
        const picture = new Image();
        picture.src = `data:image/png;base64,${png}`;
        await picture.decode();
        const canvas = document.createElement('canvas');
        canvas.width = picture.width;
        canvas.height = picture.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('2D-контекст недоступен');
        context.drawImage(picture, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const colors = new Set<number>();
        for (let index = 0; index < pixels.length; index += 4)
          colors.add(
            ((pixels[index] ?? 0) << 16) |
              ((pixels[index + 1] ?? 0) << 8) |
              (pixels[index + 2] ?? 0),
          );
        return colors.size;
      }, image);
    });
  }

  /**
   * Сверяет таблицу значений открытой 3D-мапы с данными конфигурации профиля.
   * @param stored Данные мапы из профиля.
   * @param expected Пункт Expected results.
   */
  async checkTableMatchesProfile(stored: ThreeDimensionalMapBody, expected: string): Promise<void> {
    const { x, y, z } = stored;
    await this.checkElementCount(this.axisCells, x.data.length, expected);
    await this.checkBelow(
      countMaxDeviation(await this.readCellNumbers(this.axisCells), x.data),
      countDisplayTolerance(x.precion),
      `расхождение оси X (${x.units}) таблицы с профилем`,
      expected,
    );
    await this.checkElementCount(this.rowAxisCells, y.data.length, expected);
    await this.checkBelow(
      countMaxDeviation(await this.readCellNumbers(this.rowAxisCells), y.data),
      countDisplayTolerance(y.precion),
      `расхождение оси Y (${y.units}) таблицы с профилем`,
      expected,
    );
    await this.checkElementCount(this.matrixCells, x.data.length * y.data.length, expected);
    const matrix = await this.readCellMatrix();
    await this.checkEqual(matrix.length, z.data.length, 'строк значений в таблице', expected);
    await this.checkBelow(
      countMaxDeviation(matrix.flat(), z.data.flat()),
      countDisplayTolerance(stored.precion),
      `расхождение значений (${z.units}) таблицы с профилем`,
      expected,
    );
  }

  /**
   * Сверяет 3D-график открытой мапы с данными конфигурации профиля: график виден, построен по осям,
   * значениям, диапазону и единицам мапы и отрисован на canvas.
   * @param stored Данные мапы из профиля.
   * @param expected Пункт Expected results.
   */
  async checkPlotMatchesProfile(stored: ThreeDimensionalMapBody, expected: string): Promise<void> {
    await this.checkVisibility(this.plotCanvas, expected);
    const build = await this.readPlotBuild();
    await this.checkEqual(build.canvasId, data.plotCanvasId, 'canvas 3D-графика', expected);
    await this.checkDeepEqual(build.x, stored.x.data, 'ось X 3D-графика', expected);
    await this.checkDeepEqual(build.y, stored.y.data, 'ось Y 3D-графика', expected);
    await this.checkDeepEqual(build.z, stored.z.data, 'значения 3D-графика', expected);
    await this.checkDeepEqual(
      [build.min, build.max],
      [stored.min, stored.max],
      'диапазон значений 3D-графика',
      expected,
    );
    await this.checkDeepEqual(
      build.units,
      [stored.x.units, stored.y.units, stored.z.units],
      'единицы осей 3D-графика',
      expected,
    );
    await this.checkMinimum(
      await this.countPlotColors(),
      data.minPlotColors,
      'цветов на снимке 3D-графика',
      expected,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль "AAT-REAL ECMTCM 1" открыт в ECU Editor;
   * запись построений 3D-графика начата до выбора мапы.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.startPlotRecording();
  }

  /**
   * Сценарий AA-900720-001: в ECU Editor выбирается мапа с 3D-графиком "Torque to Fuel Qty (EOM0)";
   * таблица значений и 3D-график сверяются с данными конфигурации профиля.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkThreeDimensionalMap({
    threeDimensionalMapPage: page,
    expectedResult,
  }: ThreeDimensionalMapFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1 (Preconditions фикстуры): профиль открыт в ECU Editor.
    // Шаг 2: выбрать мапу в левой секции; 2.1 — мапа открыта, таблица и 3D-график по данным профиля.
    await page.selectMapByPath(map);
    await page.checkText(page.openedMapName, formatExactText(map.name), expected.mapOpened);

    const stored = (await page.readProfileMapData(map)) as unknown as ThreeDimensionalMapBody;
    // Мапа кейса должна быть 3D (тип Z) с данными по обеим осям, иначе сверка была бы пустой.
    await page.checkEqual(stored.type, data.mapType, `тип мапы "${map.name}" в профиле`);
    await page.checkEqual(stored.z.data.length > 1, true, `строк значений "${map.name}" в профиле`);

    await page.checkTableMatchesProfile(stored, expected.mapOpened);
    await page.checkPlotMatchesProfile(stored, expected.mapOpened);
    await page.checkText(page.openedMapName, formatExactText(map.name), expectedResult);
  }
}
