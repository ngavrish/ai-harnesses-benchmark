import { test, type Response } from '@playwright/test';
import { ECU_PROFILE_DRAFT_EDITOR as editorData } from '../testdata/ecuProfileDraftEditor.js';
import { THREE_DIMENSIONAL_AXIS_VALUE_CHANGE as data } from '../testdata/threeDimensionalAxisValueChange.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalTableSelectionPage } from './ThreeDimensionalTableSelectionPage.js';

type AxisValueChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalAxisValueChangeFixtures.js').test>[2]
>[0];

/** Данные, которыми редактор перестраивает 3D-график: значения осей и значений мапы. */
type PlotData = { x: number[]; y: number[]; z: number[][] };

/** Команда выбора, переданная 3D-графику таблицей при выборе ячеек оси. */
type AxisSelection = { itemsAxisX?: number[]; itemsAxisY?: number[] };

/** Центр точек столбца на изображении 3D-графика (по буферу распознавания нажатий) и число видимых точек. */
type ColumnCenter = { x: number; y: number; points: number };

/** 3D-график, который возвращает построитель редактора: выбор и перестроение по командам таблицы. */
type SurfacePlot = {
  select?: (items: unknown) => unknown;
  update?: (plotData: PlotData) => unknown;
};

/** Окно редактора с построителем 3D-графика, журналами его команд и буфером распознавания нажатий. */
type AxisWindow = {
  Plot?: { createPlot?: (canvasId: string, plotData: PlotData, readonly: boolean) => SurfacePlot };
  plotCreateData?: PlotData[];
  plotUpdates?: PlotData[];
  plotAxisSelections?: AxisSelection[];
  pickBuffer?: { width: number; height: number; pixels: Uint8Array };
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
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", выбор одной ячейки
 * значений оси X и изменение её значения в таблице и на графике; подготовка и уборка кейса AA-900725-001.
 * Черновой профиль, выбор мапы и запись выбора графика — как в AA-900724-001.
 */
export class ThreeDimensionalAxisValueChangePage extends ThreeDimensionalTableSelectionPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит поле "Adjust" активной панели таблицы (значение выделенных ячеек).
   * @returns Локатор поля ввода.
   */
  get adjustInput() {
    return this.editorPage.locator('.sheet-panel-header-active #adjustInput');
  }

  /**
   * Начинает запись команд 3D-графика: к записи AA-900723-001 (буфер распознавания точек) добавляются
   * журналы данных построения, перестроения графика и выбора ячеек оси. Выбор ячеек оси передаётся
   * графику объектом {itemsAxisX, itemsAxisY}, а не списком точек, поэтому запись выбора AA-900724-001
   * здесь не ставится. Поведение графика не меняется.
   */
  async startAxisChangeRecording(): Promise<void> {
    await this.startPlotSelectionRecording();
    await test.step(`Установить запись перестроения 3D-графика [canvas=${plotData.plotCanvasId}]`, () =>
      this.editorPage.evaluate(() => {
        const target = window as AxisWindow;
        target.plotCreateData = [];
        target.plotUpdates = [];
        target.plotAxisSelections = [];
        const plot = target.Plot;
        const build = plot?.createPlot;
        if (!plot || !build) throw new Error('Построитель 3D-графика не найден');
        plot.createPlot = (id, options, readonly) => {
          target.plotCreateData?.push(JSON.parse(JSON.stringify(options)) as PlotData);
          const surface = build.call(plot, id, options, readonly);
          const select = surface.select;
          if (select)
            surface.select = (items) => {
              if (
                items &&
                typeof items === 'object' &&
                ('itemsAxisX' in items || 'itemsAxisY' in items)
              )
                target.plotAxisSelections?.push(JSON.parse(JSON.stringify(items)) as AxisSelection);
              return select.call(surface, items);
            };
          const update = surface.update;
          if (update)
            surface.update = (next) => {
              target.plotUpdates?.push(JSON.parse(JSON.stringify(next)) as PlotData);
              return update.call(surface, next);
            };
          return surface;
        };
      }));
  }

  /**
   * Читает данные, с которыми был построен 3D-график открытой мапы.
   * @returns Данные построения графика.
   */
  async readPlotCreateData(): Promise<PlotData> {
    return test.step(`Прочитать данные построения 3D-графика [canvas=${plotData.plotCanvasId}]`, async () => {
      const created = await this.editorPage.evaluate(
        () => (window as AxisWindow).plotCreateData?.at(-1) ?? null,
      );
      if (!created) throw new Error('3D-график не построен');
      return created;
    });
  }

  /**
   * Читает последнюю команду выбора ячеек оси, переданную 3D-графику таблицей.
   * @returns Команда выбора или null.
   */
  async readAxisSelection(): Promise<AxisSelection | null> {
    return test.step(`Прочитать выбор ячеек оси, переданный 3D-графику [canvas=${plotData.plotCanvasId}]`, async () => {
      await expect
        .poll(() => this.countAxisSelections(), { timeout: plotData.selectTimeoutMs })
        .toBeGreaterThan(0);
      return this.editorPage.evaluate(
        () => (window as AxisWindow).plotAxisSelections?.at(-1) ?? null,
      );
    });
  }

  /**
   * Считает команды выбора ячеек оси, переданные 3D-графику.
   * @returns Число команд.
   */
  async countAxisSelections(): Promise<number> {
    return this.editorPage.evaluate(() => (window as AxisWindow).plotAxisSelections?.length ?? 0);
  }

  /**
   * Читает данные последнего перестроения 3D-графика, дождавшись хотя бы одного перестроения.
   * @returns Данные перестроения графика.
   */
  async readPlotUpdate(): Promise<PlotData> {
    return test.step(`Прочитать данные перестроения 3D-графика [canvas=${plotData.plotCanvasId}]`, async () => {
      await expect
        .poll(() => this.countPlotUpdates(), { timeout: plotData.selectTimeoutMs })
        .toBeGreaterThan(0);
      const updated = await this.editorPage.evaluate(
        () => (window as AxisWindow).plotUpdates?.at(-1) ?? null,
      );
      if (!updated) throw new Error('3D-график не перестроен');
      return updated;
    });
  }

  /**
   * Считает перестроения 3D-графика.
   * @returns Число перестроений.
   */
  async countPlotUpdates(): Promise<number> {
    return this.editorPage.evaluate(() => (window as AxisWindow).plotUpdates?.length ?? 0);
  }

  /**
   * Читает центр точек столбца на изображении 3D-графика по буферу распознавания нажатий
   * (у пикселя точки красная составляющая = номер столбца, строки буфера идут снизу вверх).
   * @param column Индекс столбца (ось X).
   * @returns Центр точек столбца и число видимых точек.
   */
  async readColumnCenter(column: number): Promise<ColumnCenter> {
    return this.editorPage.evaluate(
      ({ target, alpha }) => {
        const buffer = (window as AxisWindow).pickBuffer;
        if (!buffer) return { x: 0, y: 0, points: 0 };
        const rows = new Set<number>();
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        for (let row = 0; row < buffer.height; row += 1)
          for (let col = 0; col < buffer.width; col += 1) {
            const index = (row * buffer.width + col) * 4;
            if (buffer.pixels[index + 3] !== alpha || buffer.pixels[index] !== target) continue;
            rows.add(buffer.pixels[index + 1] ?? -1);
            sumX += col;
            sumY += buffer.height - row;
            count += 1;
          }
        if (count === 0) return { x: 0, y: 0, points: 0 };
        return { x: sumX / count, y: sumY / count, points: rows.size };
      },
      { target: column, alpha: plotData.pickPointAlpha },
    );
  }

  /**
   * Считает смещение центра точек столбца на изображении 3D-графика относительно исходного.
   * @param column Индекс столбца (ось X).
   * @param initial Исходный центр точек столбца.
   * @returns Смещение, px.
   */
  async countColumnShift(column: number, initial: ColumnCenter): Promise<number> {
    const center = await this.readColumnCenter(column);
    if (center.points === 0) return 0;
    return Math.hypot(center.x - initial.x, center.y - initial.y);
  }

  /**
   * Дожидается, пока 3D-график перерисуется и центр точек столбца сместится не меньше порога.
   * @param column Индекс столбца (ось X).
   * @param initial Исходный центр точек столбца.
   * @returns Смещение центра точек столбца, px.
   */
  async waitForColumnShift(column: number, initial: ColumnCenter): Promise<number> {
    const countShift = this.countColumnShift.bind(this);
    return test.step(`Дождаться перерисовки точек столбца 3D-графика [столбец=${column}]`, async () => {
      await expect
        .poll(() => countShift(column, initial), { timeout: plotData.selectTimeoutMs })
        .toBeGreaterThanOrEqual(data.minColumnShiftPx);
      return countShift(column, initial);
    });
  }

  /**
   * Выбирает одну ячейку значений оси X (заголовок столбца таблицы).
   * @param index Индекс столбца.
   */
  async selectAxisCell(index: number): Promise<void> {
    await this.click(this.getColumnHeader(index));
  }

  /**
   * Вводит значение выделенной ячейки в поле "Adjust", нажимает Enter и дожидается ответа стенда на
   * сохранение мапы.
   * @param value Новое значение (или число для выражения с префиксом).
   * @param operator Префикс выражения поля "Adjust": "=" задаёт значение, "+" прибавляет число.
   * @returns Ответ стенда на сохранение мапы.
   */
  async submitAxisValue(value: string, operator: string = data.adjustPrefix): Promise<Response> {
    const prefix = `${editorData.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: editorData.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.fill(this.adjustInput, `${operator}${value}`);
    await this.press(this.adjustInput, 'Enter');
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
  }

  /**
   * Сценарий AA-900725-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком, в таблице
   * выбирается одна ячейка значений оси X и её значение меняется; новое значение видно в таблице,
   * 3D-график перестроен с ним, и точки этого столбца на изображении графика сместились.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkAxisValueChange({
    axisValueChangePage: page,
    expectedResult,
  }: AxisValueChangeFixtures): Promise<void> {
    const { axisCell, newValue, expected } = data;
    const { map } = plotData;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    const header = page.getColumnHeader(axisCell.index);
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startAxisChangeRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; запомнить исходные данные графика и место столбца.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkText(header, formatExactText(axisCell.label));
    // Без отличия исходного значения от нового проверка 4.1 прошла бы без изменения.
    await page.checkEqual(axisCell.label !== newValue, true, 'исходное значение ячейки оси');
    const initialPlot = await page.readPlotCreateData();
    const initialColumn = await page.readColumnCenter(axisCell.index);
    await page.checkEqual(
      initialColumn.points,
      map.pointsCount / initialPlot.y.length,
      `видимых точек столбца ${axisCell.index} на 3D-графике до изменения`,
    );

    // Шаг 3: выбрать одну ячейку значений оси X.
    await page.selectAxisCell(axisCell.index);
    await page.checkClass(header, /\bsheet-map-cell-axis-selected\b/);
    await page.checkDeepEqual(
      await page.readAxisSelection(),
      { itemsAxisX: [axisCell.index], itemsAxisY: [] },
      'выбор ячейки оси, переданный 3D-графику',
    );

    // Шаг 4: изменить значение ячейки оси.
    const response = await page.submitAxisValue(newValue);
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);

    // 4.1 — таблица: ячейка оси показывает новое значение.
    await page.checkText(header, formatExactText(newValue), expected.valueChanged);

    // 4.1 — график: перестроен с новым значением этой ячейки оси, остальные данные без изменений.
    const updated = await page.readPlotUpdate();
    const expectedX = initialPlot.x.map((value, index) =>
      index === axisCell.index ? Number(newValue) : value,
    );
    await page.checkBelow(
      Math.abs((updated.x.at(axisCell.index) ?? Number.NaN) - Number(newValue)),
      data.axisTolerance,
      `отклонение значения оси X[${axisCell.index}] на 3D-графике от ${newValue}`,
      expected.valueChanged,
    );
    await page.checkDeepEqual(
      updated.x.map((value, index) => (index === axisCell.index ? Number(newValue) : value)),
      expectedX,
      'остальные значения оси X на 3D-графике',
      expected.valueChanged,
    );
    await page.checkDeepEqual(
      updated.y,
      initialPlot.y,
      'значения оси Y на 3D-графике',
      expected.valueChanged,
    );
    await page.checkDeepEqual(
      updated.z,
      initialPlot.z,
      'значения мапы на 3D-графике',
      expected.valueChanged,
    );

    // 4.1 — изображение графика: точки столбца сместились и все видны.
    const shift = await page.waitForColumnShift(axisCell.index, initialColumn);
    await page.checkMinimum(
      shift,
      data.minColumnShiftPx,
      `смещение точек столбца ${axisCell.index} на 3D-графике, px`,
      expected.valueChanged,
    );
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkEqual(
      (await page.readColumnCenter(axisCell.index)).points,
      initialColumn.points,
      `видимых точек столбца ${axisCell.index} на 3D-графике после изменения`,
      expectedResult,
    );
  }
}
