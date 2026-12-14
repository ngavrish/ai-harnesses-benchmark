import { test, type Locator } from '@playwright/test';
import { THREE_DIMENSIONAL_AXIS_LINK as data } from '../testdata/threeDimensionalAxisLink.js';
import { ThreeDimensionalMapPage } from './ThreeDimensionalMapPage.js';

type ThreeDimensionalAxisLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/threeDimensionalAxisLinkFixtures.js').test>[2]
>[0];

/** Ось мапы в данных конфигурации профиля: id осевой мапы, значения, точность и единицы. */
type LinkedAxis = { id: number | null; data: number[] | null; precion: number; units: string };

/** Данные мапы из конфигурации профиля с осями (GET /api/ECUMapDataValue/<profileId>/<catalogId>). */
type AxisMapBody = { type: string; precion: number; x: LinkedAxis | null; y: LinkedAxis | null };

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
 * ECU Editor профиля "AAT-REAL ECMTCM 1": переход по ссылке на ось X мапы с 3D-графиком
 * "Torque to Fuel Qty (EOM0)" открывает связанную осевую мапу; подготовка и уборка кейса AA-900733-001.
 */
export class ThreeDimensionalAxisLinkPage extends ThreeDimensionalMapPage {
  /**
   * Находит ссылку на ось X над таблицей открытой мапы.
   * @returns Локатор ссылки.
   */
  get axisLink(): Locator {
    return this.editorPage.locator(`.edit-linked-axis-label[title="${data.axisLinkTitle}"]`);
  }

  /**
   * Переходит по ссылке на ось X открытой мапы.
   */
  async openAxisMapByLink(): Promise<void> {
    await test.step(`Нажать ссылку на ось [title=${data.axisLinkTitle}]`, () =>
      this.axisLink.click());
  }

  /**
   * Сверяет открытую по ссылке мапу с осью X мапы с 3D-графиком: имя осевой мапы кейса, id мапы
   * в адресе редактора, данные мапы в профиле и значения в таблице.
   * @param axis Ось X мапы с 3D-графиком из конфигурации профиля.
   * @param expected Пункт Expected results.
   */
  async checkAxisMapOpened(axis: LinkedAxis, expected: string): Promise<void> {
    const axisId = axis.id ?? 0;
    const axisValues = axis.data ?? [];
    await this.checkText(this.openedMapName, formatExactText(data.axisMap.name), expected);
    await this.checkUrl(
      this.editorPage,
      new RegExp(`[?&]${data.mapIdParam}=${axisId}(?:&|$)`),
      {},
      expected,
    );

    // Осевая мапа в профиле — ряд значений без своей оси, равный оси X мапы с 3D-графиком.
    const opened = (await this.readProfileMapData({
      name: data.axisMap.name,
      catalogId: axisId,
      path: [],
    })) as unknown as AxisMapBody;
    await this.checkDeepEqual(
      opened.x?.data,
      axisValues,
      `значения мапы "${data.axisMap.name}" и ось X мапы "${data.map.name}"`,
      expected,
    );

    // Таблица открытой мапы показывает значения оси с точностью отображения мапы.
    await this.checkElementCount(this.valueCells, axisValues.length, expected);
    await this.checkBelow(
      countMaxDeviation(await this.readCellNumbers(this.valueCells), axisValues),
      0.5 * 10 ** -opened.precion + 1e-6,
      `расхождение таблицы мапы "${data.axisMap.name}" с осью X мапы "${data.map.name}"`,
      expected,
    );
  }

  /**
   * Сценарий AA-900733-001: в ECU Editor выбирается мапа с 3D-графиком "Torque to Fuel Qty (EOM0)",
   * выполняется переход по ссылке на ось; открытая мапа сверяется с осью 3D-графика.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkAxisLinkOpensAxisMap({
    threeDimensionalAxisLinkPage: page,
    expectedResult,
  }: ThreeDimensionalAxisLinkFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1 (Preconditions фикстуры): профиль открыт в ECU Editor.
    // Шаг 2: выбрать мапу с 3D-графиком в левой секции.
    await page.selectMapByPath(map);
    await page.checkText(page.openedMapName, formatExactText(map.name));
    const stored = (await page.readProfileMapData(map)) as unknown as AxisMapBody;
    const axis = stored.x;
    // Ось X мапы кейса должна ссылаться на отдельную мапу и иметь значения, иначе сверка пуста.
    await page.checkEqual(typeof axis?.id, 'number', `id мапы оси X "${map.name}" в профиле`);
    await page.checkEqual((axis?.data?.length ?? 0) > 1, true, `значения оси X "${map.name}"`);
    if (!axis) throw new Error(`У мапы "${map.name}" нет оси X`);
    await page.checkText(page.axisLink, formatExactText(axis.units));

    // Шаг 3: перейти по ссылке на ось; 3.1 — открыта мапа с осью, связанной с 3D-графиком.
    await page.openAxisMapByLink();
    await page.checkAxisMapOpened(axis, expected.axisMapOpened);
    await page.checkText(page.openedMapName, formatExactText(data.axisMap.name), expectedResult);
  }
}
