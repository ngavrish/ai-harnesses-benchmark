import { createRunName } from './runData.js';

const CASE_ID = 'AA-900737-001';

/** Значение каждой ячейки внешнего набора 2×2. */
const EXTERNAL_VALUE = '15.0';

/**
 * Данные кейса AA-900737-001: вставка клавишами Ctrl+V диапазона 2×2, скопированного клавишами Ctrl+C
 * в редакторе электронных таблиц, в мапу "Torque to Fuel Qty (EOM0)" чернового профиля.
 */
export const EXTERNAL_PASTE = {
  caseId: CASE_ID,
  title:
    'Вставка по хоткею значений, скопированных извне, переносит те же значения в диапазон того же размера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" повреждён прошлыми прогонами (строка
   * 600 RPM уже равна 15), поэтому копия делается из "AAT-REAL pub 5" (тот же Cal ID
   * F_SUPERDUTY_1112_67LCA, ECM+TCM, строка 600 = 2.1/6.9/11.3), как в AA-900734-001.
   */
  copyName: createRunName('AA-900737 draft'),
  /** Внешний редактор таблиц: страница с одним полем таблицы (значения через Tab, строки через \n). */
  sheet: {
    html: '<title>Spreadsheet</title><textarea id="sheet" rows="4" cols="40"></textarea>',
    selector: '#sheet',
    value: EXTERNAL_VALUE,
    text: `${EXTERNAL_VALUE}\t${EXTERNAL_VALUE}\n${EXTERNAL_VALUE}\t${EXTERNAL_VALUE}`,
  },
  /** Ось Y: строка 600 RPM — индекс 1; ось X: столбец 11 — индекс 1. */
  axes: { rowIndex: 1, rowLabel: '600', columnIndex: 1, columnLabel: '11' },
  /**
   * Целевой диапазон 2×2 с верхней левой ячейкой 600 RPM / 11 (ячейка sheet-map-cell-<y>-<x>), по строкам
   * слева направо.
   */
  targetPoints: [
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
  ],
  /** Размер внешнего набора: строк × столбцов. */
  rangeSize: { rows: 2, columns: 2 },
  selectAllKey: 'Control+a',
  copyKey: 'Control+c',
  pasteKey: 'Control+v',
  clipboardPermissions: ['clipboard-read', 'clipboard-write'],
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sameSize: '3.1 Размеры целевого диапазона совпадают с размерами скопированного набора.',
    sameValues: '4.1 Каждая из четырёх ячеек назначения равна скопированному значению 15.0.',
  },
};
