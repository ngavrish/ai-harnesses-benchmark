import { test } from '@playwright/test';
import { THREE_DIMENSIONAL_GRAPH_ROTATION as data } from '../testdata/threeDimensionalGraphRotation.js';
import { THREE_DIMENSIONAL_MAP } from '../testdata/threeDimensionalMap.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalMapPage } from './ThreeDimensionalMapPage.js';

type ThreeDimensionalGraphRotationFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalGraphRotationFixtures.js').test>[2]
>[0];

/** Окно редактора с журналом матриц вида 3D-графика. */
type ViewWindow = { graphViews?: number[][] };

/** Uniform-переменная WebGL с запомненным именем. */
type NamedUniform = WebGLUniformLocation & { uniformName?: string };

/**
 * Возвращает 3×3 часть поворота матрицы вида 4×4 (column-major, как в WebGL) по строкам.
 * @param view Матрица вида.
 * @returns Матрица поворота 3×3.
 */
function getRotation(view: number[]): number[][] {
  return [0, 1, 2].map((row) => [0, 1, 2].map((column) => view.at(column * 4 + row) ?? NaN));
}

/**
 * Считает угол между двумя положениями камеры: arccos((tr(R₁ᵀR₂) − 1) / 2).
 * @param from Матрица вида до перемещения курсора.
 * @param to Матрица вида после перемещения курсора.
 * @returns Угол поворота, градусы.
 */
export function countRotationAngle(from: number[], to: number[]): number {
  const first = getRotation(from);
  const second = getRotation(to);
  let trace = 0;
  for (const [row, values] of first.entries())
    for (const [column, value] of values.entries())
      trace += value * (second.at(row)?.at(column) ?? NaN);
  return (Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))) * 180) / Math.PI;
}

/**
 * Считает детерминант 3×3 части поворота матрицы вида: у чистого поворота он равен 1.
 * @param view Матрица вида.
 * @returns Детерминант.
 */
function countRotationDeterminant(view: number[]): number {
  const [[a, b, c] = [], [d, e, f] = [], [g, h, i] = []] = getRotation(view);
  const [m11, m12, m13, m21, m22, m23, m31, m32, m33] = [a, b, c, d, e, f, g, h, i].map(
    (value) => value ?? NaN,
  ) as [number, number, number, number, number, number, number, number, number];
  return (
    m11 * (m22 * m33 - m23 * m32) - m12 * (m21 * m33 - m23 * m31) + m13 * (m21 * m32 - m22 * m31)
  );
}

/**
 * ECU Editor профиля "AAT-REAL ECMTCM 1": 3D-график мапы "Torque to Fuel Qty (EOM0)" поворачивается
 * при зажатой правой кнопке мыши; подготовка и уборка кейса AA-900721-001.
 */
export class ThreeDimensionalGraphRotationPage extends ThreeDimensionalMapPage {
  /**
   * Начинает запись матриц вида (положения камеры), которые 3D-график передаёт WebGL при перерисовке:
   * график рисуется на canvas, и положение камеры недоступно из DOM. Вызовы WebGL не меняются.
   */
  async startViewRecording(): Promise<void> {
    await test.step(`Установить запись положения камеры 3D-графика [uniform=${data.viewUniform}]`, () =>
      this.editorPage.evaluate(
        ({ canvasId, uniform }) => {
          const target = window as ViewWindow;
          target.graphViews = [];
          for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
            const proto = context.prototype as WebGLRenderingContext;
            const locate = proto.getUniformLocation;
            const setMatrix = proto.uniformMatrix4fv;
            proto.getUniformLocation = function (program, name) {
              const location = locate.call(this, program, name) as NamedUniform | null;
              if (location) location.uniformName = name;
              return location;
            };
            proto.uniformMatrix4fv = function (location, transpose, value) {
              const canvas = this.canvas as HTMLCanvasElement;
              if (
                (location as NamedUniform | null)?.uniformName === uniform &&
                canvas.id === canvasId
              )
                target.graphViews?.push(Array.from(value as Float32Array));
              setMatrix.call(this, location, transpose, value);
            };
          }
        },
        { canvasId: THREE_DIMENSIONAL_MAP.plotCanvasId, uniform: data.viewUniform },
      ));
  }

  /**
   * Читает последнюю матрицу вида 3D-графика.
   * @returns Матрица вида либо пустой массив, если график ещё не рисовался.
   */
  async readLastView(): Promise<number[]> {
    return this.editorPage.evaluate(() => (window as ViewWindow).graphViews?.at(-1) ?? []);
  }

  /**
   * Читает текущее положение камеры отрисованного 3D-графика, дождавшись первого кадра.
   * @returns Матрица вида.
   */
  async readCurrentView(): Promise<number[]> {
    const readView = this.readLastView.bind(this);
    return test.step(`Прочитать положение камеры 3D-графика [uniform=${data.viewUniform}]`, async () => {
      await expect
        .poll(async () => (await readView()).length, {
          timeout: THREE_DIMENSIONAL_MAP.plotTimeoutMs,
        })
        .toBe(16);
      return readView();
    });
  }

  /**
   * Зажимает правую кнопку мыши в центре 3D-графика и перемещает курсор, не отпуская кнопку.
   */
  async pressRightButtonAndMoveOnGraph(): Promise<void> {
    const { steps, stepPx, button } = data.drag;
    await test.step(`Выполнить перемещение курсора с зажатой кнопкой мыши [кнопка=${button}, сдвиг-px=${steps * stepPx}]`, async () => {
      await this.plotCanvas.scrollIntoViewIfNeeded();
      const box = await this.plotCanvas.boundingBox();
      if (!box) throw new Error('3D-график не отображается');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const mouse = this.editorPage.mouse;
      await mouse.move(x, y);
      await mouse.down({ button });
      for (let step = 1; step <= steps; step += 1) await mouse.move(x + step * stepPx, y);
    });
  }

  /**
   * Отпускает правую кнопку мыши после перемещения курсора по графику.
   */
  async stopRightButtonPress(): Promise<void> {
    const { button } = data.drag;
    await test.step(`Выполнить отпускание кнопки мыши [кнопка=${button}]`, () =>
      this.editorPage.mouse.up({ button }));
  }

  /**
   * Дожидается поворота камеры 3D-графика от исходного положения и читает угол поворота.
   * @param initial Матрица вида до перемещения курсора.
   * @returns Угол поворота, градусы, и матрица вида после поворота.
   */
  async readRotation(initial: number[]): Promise<{ angle: number; view: number[] }> {
    const readView = this.readLastView.bind(this);
    return test.step(`Прочитать угол поворота 3D-графика [минимум-градусов=${data.minRotationDeg}]`, async () => {
      await expect
        .poll(async () => countRotationAngle(initial, await readView()), {
          timeout: data.rotationTimeoutMs,
        })
        .toBeGreaterThanOrEqual(data.minRotationDeg);
      const view = await readView();
      return { angle: countRotationAngle(initial, view), view };
    });
  }

  /**
   * Делает снимок 3D-графика.
   * @returns PNG в base64.
   */
  async takeGraphImage(): Promise<string> {
    return test.step(`Запомнить снимок 3D-графика [canvas=${THREE_DIMENSIONAL_MAP.plotCanvasId}]`, async () =>
      (await this.plotCanvas.screenshot()).toString('base64'));
  }

  /**
   * Считает число пикселей, различающихся на двух снимках 3D-графика (декодирование в браузере:
   * в проекте нет PNG-декодера). Снимки разного размера считаются полностью разными.
   * @param before Снимок до поворота (PNG base64).
   * @param after Снимок после поворота (PNG base64).
   * @returns Число изменившихся пикселей.
   */
  async countChangedPixels(before: string, after: string): Promise<number> {
    return test.step(`Прочитать число изменившихся пикселей 3D-графика [canvas=${THREE_DIMENSIONAL_MAP.plotCanvasId}]`, () =>
      this.editorPage.evaluate(
        async ([first, second]) => {
          /**
           * Декодирует PNG-снимок в пиксели.
           * @param png Снимок в base64.
           * @returns Пиксели снимка.
           */
          const decode = async (png: string): Promise<ImageData> => {
            const picture = new Image();
            picture.src = `data:image/png;base64,${png}`;
            await picture.decode();
            const canvas = document.createElement('canvas');
            canvas.width = picture.width;
            canvas.height = picture.height;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('2D-контекст недоступен');
            context.drawImage(picture, 0, 0);
            return context.getImageData(0, 0, canvas.width, canvas.height);
          };
          const [a, b] = [await decode(first), await decode(second)];
          if (a.width !== b.width || a.height !== b.height) return a.width * a.height;
          let changed = 0;
          for (let index = 0; index < a.data.length; index += 4)
            if (
              a.data[index] !== b.data[index] ||
              a.data[index + 1] !== b.data[index + 1] ||
              a.data[index + 2] !== b.data[index + 2]
            )
              changed += 1;
          return changed;
        },
        [before, after] as const,
      ));
  }

  /**
   * Выполняет Preconditions: вход техником A, профиль "AAT-REAL ECMTCM 1" открыт в ECU Editor;
   * запись положения камеры 3D-графика начата до выбора мапы.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.startViewRecording();
  }

  /**
   * Сценарий AA-900721-001: в ECU Editor выбирается мапа с 3D-графиком "Torque to Fuel Qty (EOM0)";
   * при зажатой правой кнопке мыши и перемещении курсора график поворачивается.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkGraphRotation({
    threeDimensionalGraphRotationPage: page,
    expectedResult,
  }: ThreeDimensionalGraphRotationFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1 (Preconditions фикстуры): профиль открыт в ECU Editor.
    // Шаг 2: выбрать мапу в левой секции; график построен и отрисован до вращения.
    await page.selectMapByPath(map);
    await page.readPlotBuild();
    await page.checkVisibility(page.plotCanvas, expected.graphRotates);
    await page.checkMinimum(
      await page.countPlotColors(),
      THREE_DIMENSIONAL_MAP.minPlotColors,
      'цветов на снимке 3D-графика до вращения',
    );
    const initialView = await page.readCurrentView();
    const initialImage = await page.takeGraphImage();

    // Шаг 3: зажать правую кнопку мыши на графике и переместить курсор; 3.1 — график вращается.
    await page.pressRightButtonAndMoveOnGraph();
    const rotation = await page.readRotation(initialView);
    await page.checkMinimum(
      rotation.angle,
      data.minRotationDeg,
      'угол поворота 3D-графика, градусы',
      expected.graphRotates,
    );
    await page.checkBelow(
      Math.abs(countRotationDeterminant(rotation.view) - 1),
      data.rotationDetTolerance,
      'отклонение детерминанта поворота 3D-графика от 1 (без масштаба и отражения)',
      expected.graphRotates,
    );
    const rotatedImage = await page.takeGraphImage();
    await page.stopRightButtonPress();
    await page.checkMinimum(
      await page.countChangedPixels(initialImage, rotatedImage),
      data.minChangedPixels,
      'изменившихся пикселей 3D-графика после поворота',
      expectedResult,
    );
  }
}
