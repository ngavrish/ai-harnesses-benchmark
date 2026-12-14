import { createRunName } from './runData.js';

const CASE_ID = 'AA-900728-001';

/**
 * Данные кейса AA-900728-001: значения нескольких ячеек мапы с 3D-графиком "Torque to Fuel Qty (EOM0)"
 * меняются в таблице и на графике.
 */
export const THREE_DIMENSIONAL_CELLS_VALUE_CHANGE = {
  caseId: CASE_ID,
  title: 'Значения нескольких ячеек меняются в таблице и на 3D-графике',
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
  copyName: createRunName('AA-900728 draft'),
  /** Строка 600 RPM (ось Y, индекс 1). */
  row: { y: 1, label: '600' },
  /** Столбцы 11–74 (ось X, индексы 1..3); ячейка таблицы sheet-map-cell-<y>-<x>. */
  columns: [
    { x: 1, label: '11' },
    { x: 2, label: '37' },
    { x: 3, label: '74' },
  ],
  /** Новое значение шага 4. */
  newValue: '15.0',
  /** Префикс выражения поля "Adjust": "=" задаёт значение выделенных ячеек. */
  adjustPrefix: '=',
  /**
   * Смещение центра каждой точки на изображении 3D-графика, px. Без изменения значения центр не
   * смещается (0); при 2.1 → 15.0 — ≈9 px, при 11.3 → 15.0 ожидается ≈2–3 px, поэтому порог 1 px.
   */
  minPointShiftPx: 1,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    valuesChanged: '4.1 Значения изменились в таблице и на графике.',
  },
};
