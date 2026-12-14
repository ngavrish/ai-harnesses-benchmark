import { createRunName } from './runData.js';

const CASE_ID = 'AA-900735-001';

/**
 * Данные кейса AA-900735-001: copy/paste по хоткеям в другую мапу переносит те же значения в диапазон
 * того же размера.
 */
export const MAP_COPY_PASTE_OTHER_MAP = {
  caseId: CASE_ID,
  title: 'Copy/paste по хоткеям в другую мапу переносит те же значения в диапазон того же размера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона вместо общего "AAT-REAL AA-900675 copy": копия
   * "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, те же мапы).
   */
  profileName: createRunName('AA-900735 draft'),
  /** Мапа A — источник копирования. */
  sourceMap: {
    name: 'Torque axis Tq to Fuel Qty (EOM0)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
  },
  /** Мапа B — назначение вставки. */
  targetMap: {
    name: 'Torque axis Tq to Fuel Qty (EOM1)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM1)'],
  },
  /** Диапазон кейса: первые две строки и первые два столбца (индексы с 0). */
  rows: [0, 1],
  columns: [0, 1],
  copyKey: 'Control+c',
  pasteKey: 'Control+v',
  cellIdPattern: /^sheet-map-cell-(\d+)-(\d+)$/,
  api: { mapValue: '/api/ECUMapDataValue/' },
  /** Имя ошибки Playwright при истечении тайм-аута: только она повторяет вход. */
  timeoutErrorName: 'TimeoutError',
  /** Одна попытка протяжки внутри повторов до editorTimeoutMs. */
  selectionTimeoutMs: 5000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    size: '4.1 Размеры целевого диапазона совпадают с размерами скопированного.',
    values:
      '5.1 Каждая ячейка назначения равна скопированному значению из той же позиции исходного диапазона мапы A.',
  },
};
