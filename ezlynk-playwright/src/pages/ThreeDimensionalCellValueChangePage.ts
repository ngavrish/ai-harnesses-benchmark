import { test } from '@playwright/test';
import { THREE_DIMENSIONAL_CELL_VALUE_CHANGE as data } from '../testdata/threeDimensionalCellValueChange.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalAxisValueChangePage } from './ThreeDimensionalAxisValueChangePage.js';

type CellValueChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalCellValueChangeFixtures.js').test>[2]
>[0];

/** Точка 3D-мапы: x — столбец оси X, y — строка оси Y. */
type MapPoint = { x: number; y: number };

/** Центр точки на изображении 3D-графика (по буферу распознавания нажатий) и число её пикселей. */
type PointCenter = { x: number; y: number; pixels: number };

/** Окно редактора с буфером распознавания нажатий 3D-графика. */
type PickWindow = { pickBuffer?: { width: number; height: number; pixels: Uint8Array } };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: мапа с 3D-графиком "Torque to Fuel Qty (EOM0)", изменение значения одной
 * ячейки в таблице и на графике; подготовка и уборка кейса AA-900727-001. Запись команд графика и ввод
 * "Adjust" — как в AA-900725-001.
 */
export class ThreeDimensionalCellValueChangePage extends ThreeDimensionalAxisValueChangePage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Выполняет вход техником A. Открытие формы входа стенд иногда прерывает своим переходом на
   * /account/login (после сброса cookies в повторе базового входа): тогда вход повторяется ещё раз.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
    } catch (error) {
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
      await super.logIn();
    }
  }

  /**
   * Выбирает одну ячейку таблицы значений мапы.
   * @param point Точка мапы.
   */
  async selectMapCell(point: MapPoint): Promise<void> {
    await this.click(this.getPointCell(point));
  }

  /**
   * Читает центр точки на изображении 3D-графика по буферу распознавания нажатий (у пикселя точки
   * красная составляющая = номер столбца, зелёная = номер строки; строки буфера идут снизу вверх).
   * @param point Точка мапы.
   * @returns Центр точки и число её пикселей.
   */
  async readPointCenter(point: MapPoint): Promise<PointCenter> {
    return this.editorPage.evaluate(
      ({ target, alpha }) => {
        const buffer = (window as PickWindow).pickBuffer;
        if (!buffer) return { x: 0, y: 0, pixels: 0 };
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        for (let row = 0; row < buffer.height; row += 1)
          for (let col = 0; col < buffer.width; col += 1) {
            const index = (row * buffer.width + col) * 4;
            if (
              buffer.pixels[index + 3] !== alpha ||
              buffer.pixels[index] !== target.x ||
              buffer.pixels[index + 1] !== target.y
            )
              continue;
            sumX += col;
            sumY += buffer.height - row;
            count += 1;
          }
        if (count === 0) return { x: 0, y: 0, pixels: 0 };
        return { x: sumX / count, y: sumY / count, pixels: count };
      },
      { target: point, alpha: plotData.pickPointAlpha },
    );
  }

  /**
   * Считает смещение центра точки на изображении 3D-графика относительно исходного.
   * @param point Точка мапы.
   * @param initial Исходный центр точки.
   * @returns Смещение, px (0, если точка не видна).
   */
  async countPointShift(point: MapPoint, initial: PointCenter): Promise<number> {
    const center = await this.readPointCenter(point);
    if (center.pixels === 0) return 0;
    return Math.hypot(center.x - initial.x, center.y - initial.y);
  }

  /**
   * Дожидается, пока 3D-график перерисуется и центр точки сместится не меньше порога.
   * @param point Точка мапы.
   * @param initial Исходный центр точки.
   * @returns Смещение центра точки, px.
   */
  async waitForPointShift(point: MapPoint, initial: PointCenter): Promise<number> {
    const countShift = this.countPointShift.bind(this);
    const key = `${point.y}-${point.x}`;
    return test.step(`Дождаться перерисовки точки 3D-графика [точка=${key}]`, async () => {
      await expect
        .poll(() => countShift(point, initial), { timeout: plotData.selectTimeoutMs })
        .toBeGreaterThanOrEqual(data.minPointShiftPx);
      return countShift(point, initial);
    });
  }

  /**
   * Сценарий AA-900727-001: в ECU Editor чернового профиля выбирается мапа с 3D-графиком и значение
   * ячейки (строка 600 RPM, столбец 11) меняется на 15.0; новое значение видно в таблице, 3D-график
   * перестроен с ним, и точка на изображении графика сместилась.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkCellValueChange({
    cellValueChangePage: page,
    expectedResult,
  }: CellValueChangeFixtures): Promise<void> {
    const { cell, newValue, expected } = data;
    const { map } = plotData;
    const point = { x: cell.x, y: cell.y };

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    await page.startAxisChangeRecording();

    // Шаг 2: выбрать мапу с 3D-графиком в левой секции; запомнить исходные данные графика и место точки.
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(map.name));
    await page.waitForPickablePoints();
    await page.checkText(page.getRowHeader(cell.y), formatExactText(cell.rowLabel));
    await page.checkText(page.getColumnHeader(cell.x), formatExactText(cell.columnLabel));
    const tableCell = page.getPointCell(point);
    const initialText = ((await tableCell.textContent()) ?? '').trim();
    // Без отличия исходного значения от нового проверка 3.1 прошла бы без изменения.
    await page.checkEqual(
      Number(initialText) !== Number(newValue),
      true,
      'исходное значение ячейки',
    );
    const initialPlot = await page.readPlotCreateData();
    const initialPoint = await page.readPointCenter(point);
    await page.checkMinimum(
      initialPoint.pixels,
      1,
      `пикселей точки ${cell.rowLabel}/${cell.columnLabel} на 3D-графике до изменения`,
    );

    // Шаг 3: изменить значение ячейки в строке 600 RPM, столбце 11 на 15.0.
    await page.selectMapCell(point);
    await page.checkClass(tableCell, /\bsheet-map-cell-selected\b/);
    const response = await page.submitAxisValue(newValue, data.adjustPrefix);
    await page.checkEqual(response.ok(), true, `сохранение мапы "${map.name}" принято стендом`);

    // 3.1 — таблица: ячейка показывает новое значение.
    await page.checkText(tableCell, formatExactText(newValue), expected.valueChanged);

    // 3.1 — график: перестроен с новым значением этой точки, остальные данные без изменений.
    const updated = await page.readPlotUpdate();
    await page.checkBelow(
      Math.abs((updated.z.at(cell.y)?.at(cell.x) ?? Number.NaN) - Number(newValue)),
      data.valueTolerance,
      `отклонение значения точки ${cell.rowLabel}/${cell.columnLabel} на 3D-графике от ${newValue}`,
      expected.valueChanged,
    );
    const expectedZ = initialPlot.z.map((row, y) =>
      row.map((value, x) => (y === cell.y && x === cell.x ? Number(newValue) : value)),
    );
    await page.checkDeepEqual(
      updated.z.map((row, y) =>
        row.map((value, x) => (y === cell.y && x === cell.x ? Number(newValue) : value)),
      ),
      expectedZ,
      'остальные значения мапы на 3D-графике',
      expected.valueChanged,
    );
    await page.checkDeepEqual(
      { x: updated.x, y: updated.y },
      { x: initialPlot.x, y: initialPlot.y },
      'значения осей на 3D-графике',
      expected.valueChanged,
    );

    // 3.1 — изображение графика: точка сместилась и видна.
    // expectedResult — текст пункта 3.1 из uiExpectedResults.json.
    await page.checkMinimum(
      await page.waitForPointShift(point, initialPoint),
      data.minPointShiftPx,
      `смещение точки ${cell.rowLabel}/${cell.columnLabel} на 3D-графике, px`,
      expectedResult,
    );
  }
}
