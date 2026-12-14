import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_GRAPH_ZOOM as data } from '../testdata/threeDimensionalGraphZoom.js';
import { THREE_DIMENSIONAL_MAP } from '../testdata/threeDimensionalMap.js';
import { expect } from '../ui/failureEvidence.js';
import {
  countRotationAngle,
  ThreeDimensionalGraphRotationPage,
} from './ThreeDimensionalGraphRotationPage.js';

type ThreeDimensionalGraphZoomFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalGraphZoomFixtures.js').test>[2]
>[0];

/** Кнопка масштаба на 3D-графике. */
type ZoomButton = keyof typeof data.zoomButtons;

/** Положение камеры 3D-графика после изменения масштаба. */
type ZoomState = { view: number[]; distance: number; image: string };

/**
 * Считает расстояние от камеры до центра 3D-графика: длина переноса матрицы вида 4×4 (column-major).
 * @param view Матрица вида.
 * @returns Расстояние в единицах сцены.
 */
function countCameraDistance(view: number[]): number {
  return Math.hypot(view.at(12) ?? NaN, view.at(13) ?? NaN, view.at(14) ?? NaN);
}

/**
 * ECU Editor профиля "AAT-REAL ECMTCM 1": масштаб 3D-графика мапы "Torque to Fuel Qty (EOM0)" меняется
 * кнопками на графике и колёсиком мыши; подготовка и уборка кейса AA-900722-001.
 */
export class ThreeDimensionalGraphZoomPage extends ThreeDimensionalGraphRotationPage {
  /**
   * Находит кнопку масштаба на 3D-графике.
   * @param button Увеличить или уменьшить.
   * @returns Кнопка масштаба.
   */
  getZoomButton(button: ZoomButton): Locator {
    return this.editorPage.locator(data.plotContainer).locator(data.zoomButtons[button].selector);
  }

  /**
   * Нажимает кнопку масштаба на 3D-графике.
   * @param button Увеличить или уменьшить.
   */
  async clickZoomButton(button: ZoomButton): Promise<void> {
    await test.step(`Нажать кнопку масштаба 3D-графика [кнопка=${data.zoomButtons[button].name}]`, () =>
      this.click(this.getZoomButton(button)));
  }

  /**
   * Прокручивает колёсико мыши с курсором в центре 3D-графика.
   */
  async scrollWheelOnGraph(): Promise<void> {
    await test.step(`Прокрутить колёсико мыши над 3D-графиком [сдвиг-px=${data.wheelDeltaY}]`, async () => {
      await this.plotCanvas.scrollIntoViewIfNeeded();
      const box = await this.plotCanvas.boundingBox();
      if (!box) throw new Error('3D-график не отображается');
      const mouse = this.editorPage.mouse;
      await mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await mouse.wheel(0, data.wheelDeltaY);
    });
  }

  /**
   * Читает число кадров 3D-графика, записанных с начала записи положения камеры.
   * @returns Число кадров.
   */
  async countGraphFrames(): Promise<number> {
    return this.editorPage.evaluate(
      () => (window as { graphViews?: number[][] }).graphViews?.length ?? 0,
    );
  }

  /**
   * Дожидается, пока расстояние от камеры до графика изменится не меньше чем на порог и перерисовка
   * закончится (между двумя опросами нет новых кадров); затем запоминает положение камеры и снимок.
   * @param before Расстояние до изменения масштаба.
   * @returns Положение камеры, расстояние и снимок графика в новом масштабе.
   */
  async readZoomedState(before: number): Promise<ZoomState> {
    const readView = this.readLastView.bind(this);
    const countFrames = this.countGraphFrames.bind(this);
    return test.step(`Дождаться изменения масштаба 3D-графика [минимум-доля=${data.minZoomRatio}]`, async () => {
      let frames = -1;
      await expect
        .poll(
          async () => {
            const current = await countFrames();
            const settled = current === frames;
            frames = current;
            const ratio = Math.abs(countCameraDistance(await readView()) - before) / before;
            return settled && ratio >= data.minZoomRatio;
          },
          { timeout: data.zoomTimeoutMs },
        )
        .toBe(true);
      const view = await readView();
      return { view, distance: countCameraDistance(view), image: await this.takeGraphImage() };
    });
  }

  /**
   * Проверяет, что изменился именно масштаб: расстояние до графика изменилось не меньше чем на порог
   * в нужную сторону, поворот графика остался прежним и изображение на экране изменилось.
   * @param from Положение до изменения масштаба.
   * @param to Положение после изменения масштаба.
   * @param direction Ожидаемое направление: ближе (увеличение), дальше (уменьшение) или любое.
   * @param expected Пункт Expected results.
   */
  async checkZoomChanged(
    from: ZoomState,
    to: ZoomState,
    direction: 'closer' | 'farther' | 'any',
    expected: string,
  ): Promise<void> {
    const change = (to.distance - from.distance) / from.distance;
    const signed =
      direction === 'closer' ? -change : direction === 'farther' ? change : Math.abs(change);
    await this.checkMinimum(
      signed,
      data.minZoomRatio,
      `относительное изменение расстояния до 3D-графика (${direction})`,
      expected,
    );
    await this.checkBelow(
      countRotationAngle(from.view, to.view),
      data.maxRotationDeg,
      'угол поворота 3D-графика при изменении масштаба, градусы',
      expected,
    );
    await this.checkMinimum(
      await this.countChangedPixels(from.image, to.image),
      data.minChangedPixels,
      'изменившихся пикселей 3D-графика после изменения масштаба',
      expected,
    );
  }

  /**
   * Сценарий AA-900722-001: в ECU Editor выбирается мапа с 3D-графиком "Torque to Fuel Qty (EOM0)";
   * масштаб графика меняется кнопками на графике и колёсиком мыши.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkGraphZoom({
    threeDimensionalGraphZoomPage: page,
    expectedResult,
  }: ThreeDimensionalGraphZoomFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1 (Preconditions фикстуры): профиль открыт в ECU Editor.
    // Шаг 2: выбрать мапу в левой секции; график построен и отрисован.
    await page.selectMapByPath(map);
    await page.readPlotBuild();
    await page.checkVisibility(page.plotCanvas, expected.buttonsZoom);
    await page.checkMinimum(
      await page.countPlotColors(),
      THREE_DIMENSIONAL_MAP.minPlotColors,
      'цветов на снимке 3D-графика до изменения масштаба',
    );
    const initialView = await page.readCurrentView();
    const initial: ZoomState = {
      view: initialView,
      distance: countCameraDistance(initialView),
      image: await page.takeGraphImage(),
    };

    // Шаг 3: изменить масштаб кнопками на графике; 3.1 — масштаб меняется.
    await page.checkVisibility(page.getZoomButton('in'), expected.buttonsZoom);
    await page.checkVisibility(page.getZoomButton('out'), expected.buttonsZoom);
    await page.clickZoomButton('in');
    const zoomedIn = await page.readZoomedState(initial.distance);
    await page.checkZoomChanged(initial, zoomedIn, 'closer', expected.buttonsZoom);
    await page.clickZoomButton('out');
    const zoomedOut = await page.readZoomedState(zoomedIn.distance);
    await page.checkZoomChanged(zoomedIn, zoomedOut, 'farther', expected.buttonsZoom);

    // Шаг 4: изменить масштаб колёсиком мыши; 4.1 — масштаб меняется.
    await page.scrollWheelOnGraph();
    const wheeled = await page.readZoomedState(zoomedOut.distance);
    await page.checkZoomChanged(zoomedOut, wheeled, 'any', expectedResult);
  }
}
