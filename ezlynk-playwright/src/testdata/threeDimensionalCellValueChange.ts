import { createRunName } from './runData.js';

const CASE_ID = 'AA-900727-001';

/**
 * Данные кейса AA-900727-001: значение одной ячейки мапы с 3D-графиком "Torque to Fuel Qty (EOM0)"
 * меняется в таблице и на графике.
 */
export const THREE_DIMENSIONAL_CELL_VALUE_CHANGE = {
  caseId: CASE_ID,
  title: 'Значение одной ячейки меняется в таблице и на 3D-графике',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только для чтения),
   * а данные этой мапы испорчены прежними прогонами. Поэтому черновик делается из "AAT-REAL pub 5"
   * (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, конфигурации по умолчанию).
   */
  copyName: createRunName('AA-900727 draft'),
  /**
   * Ячейка шага 3: строка 600 RPM (ось Y, индекс 1), столбец 11 (ось X, индекс 1);
   * x/y — индексы точки графика (ячейка sheet-map-cell-<y>-<x>).
   */
  cell: { x: 1, y: 1, rowLabel: '600', columnLabel: '11' },
  /** Новое значение шага 3. */
  newValue: '15.0',
  /** Префикс выражения поля "Adjust": "=" задаёт значение выделенной ячейки. */
  adjustPrefix: '=',
  /** Допуск значения на графике: полшага точности значений мапы (1 знак). */
  valueTolerance: 0.05,
  /**
   * Смещение центра точки на изображении 3D-графика, px. Вручную при 2.1 → 15.0 центр смещается
   * на ≈9 px (264.2 → 255.2 по вертикали), без изменения значения — 0.
   */
  minPointShiftPx: 3,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    valueChanged: '3.1 Значение изменилось в таблице и на графике.',
  },
};
