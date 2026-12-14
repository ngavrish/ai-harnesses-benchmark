import { createRunName } from './runData.js';

const CASE_ID = 'AA-900719-001';

/**
 * Данные кейса AA-900719-001: "Smoothing" на мапе с 2D-графиком применяется при выборе нескольких
 * ячеек.
 */
export const TWO_DIMENSIONAL_SMOOTHING = {
  caseId: CASE_ID,
  title: '"Smoothing" на мапе с 2D-графиком применяется при выборе нескольких ячеек',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только для
   * чтения), и ось "Torque axis Tq to Fuel Qty (EOM0)" в нём испорчена, поэтому черновик делается из
   * "AAT-REAL pub 5" (тот же Cal ID, ECM+TCM, та же мапа).
   */
  copyName: createRunName('AA-900719 draft'),
  /** Три первые ячейки таблицы (шаг 3); в "AAT-REAL pub 5": 0, 11, 37. */
  cells: [0, 1, 2],
  /** Ячейка за пределами выбора: сглаживание её не меняет. */
  outsideCell: 3,
  /** Тип "Smoothing", который применяет сглаживание (рядом только "None" — без сглаживания). */
  smoothingType: 'Linear',
  /** Класс неактивной кнопки типа в блоке "Smoothing". */
  inactiveClass: /\bgrey\b/,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    smoothingApplied: '4.1 Smoothing применён к выбранным ячейкам.',
  },
};
