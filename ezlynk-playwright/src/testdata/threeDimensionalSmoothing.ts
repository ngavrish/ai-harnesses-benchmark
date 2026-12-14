import { createRunName } from './runData.js';

const CASE_ID = 'AA-900731-001';

/**
 * Данные кейса AA-900731-001: "Smoothing" на мапе с 3D-графиком "Torque to Fuel Qty (EOM0)"
 * применяется при выборе нескольких ячеек.
 */
export const THREE_DIMENSIONAL_SMOOTHING = {
  caseId: CASE_ID,
  title: '"Smoothing" на мапе с 3D-графиком применяется при выборе нескольких ячеек',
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
  copyName: createRunName('AA-900731 draft'),
  /** Строка 600 RPM (ось Y, индекс 1). */
  row: { y: 1, label: '600' },
  /** Столбцы 11–74 (ось X, индексы 1..3); ячейка таблицы sheet-map-cell-<y>-<x>. */
  columns: [
    { x: 1, label: '11' },
    { x: 2, label: '37' },
    { x: 3, label: '74' },
  ],
  /** Ячейки той же строки за пределами выбора (индексы столбцов 0 и 4): сглаживание их не меняет. */
  outsideColumns: [0, 4],
  /** Тип "Smoothing", который применяет сглаживание (рядом только "None" — без сглаживания). */
  smoothingType: 'Linear',
  /** Класс неактивной кнопки типа в блоке "Smoothing". */
  inactiveClass: /\bgrey\b/,
  /** Точность значений мапы в таблице (знаков после запятой). */
  precision: 1,
  /**
   * Наибольшее смещение точек строки на изображении 3D-графика, px. Без изменения значения центр не
   * смещается (ровно 0); сглаживание меняет точки примерно на 0.5 единицы — это ≈0.3 px.
   */
  maxPointShiftPx: 0.1,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    smoothingApplied: '4.1 Smoothing применён к выбранным ячейкам.',
  },
};
