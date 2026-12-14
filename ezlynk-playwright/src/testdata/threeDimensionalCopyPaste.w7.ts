import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900734-001';

/**
 * Данные кейса AA-900734-001: copy/paste горячими клавишами внутри мапы с 3D-графиком
 * "Torque to Fuel Qty (EOM0)" переносит те же значения в диапазон того же размера.
 */
export const THREE_DIMENSIONAL_COPY_PASTE = {
  caseId: CASE_ID,
  title: 'Copy/paste по хоткеям внутри 3D-мапы переносит те же значения в диапазон того же размера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL AA-900675 copy" — общий профиль стенда, его мапы
   * менять нельзя. Поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA,
   * ECM+TCM); удаление черновика в Cleanup убирает и вставленные значения строк 3–4.
   */
  copyName: createRunName('AA-900734 draft'),
  /** 3D-мапа кейса (ECM MAPS → Injection Quantity → Main Injection). */
  map: { name: 'Torque to Fuel Qty (EOM0)' },
  /**
   * Исходный диапазон: строки 1–2, столбцы 1–2 таблицы (ячейка sheet-map-cell-<y>-<x>, индексы с 0),
   * по строкам слева направо.
   */
  sourcePoints: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  /** Целевой диапазон: строки 3–4, столбцы 1–2 таблицы, в том же порядке, что исходный. */
  targetPoints: [
    { x: 0, y: 2 },
    { x: 1, y: 2 },
    { x: 0, y: 3 },
    { x: 1, y: 3 },
  ],
  /** Размер диапазона: строк × столбцов. */
  rangeSize: { rows: 2, columns: 2 },
  /**
   * Время теста с подготовкой и уборкой: черновик создаётся в редакторе источника, затем открывается
   * со своей строки DRAFT; строки ищутся прокруткой с догрузкой порций.
   */
  testTimeoutMs: 900000,
  copyKey: 'Control+c',
  pasteKey: 'Control+v',
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    sameSize: '3.1 Размеры целевого диапазона совпадают с размерами скопированного (2×2 ячейки).',
    sameValues:
      '4.1 Каждая ячейка назначения (строки 3–4, столбцы 1–2) равна значению скопированной ячейки в той же позиции (строки 1–2, столбцы 1–2).',
  },
};
