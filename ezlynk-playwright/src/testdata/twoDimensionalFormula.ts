import { createRunName } from './runData.js';

const CASE_ID = 'AA-900717-001';

/**
 * Данные кейса AA-900717-001: формула меняет значения выбранных ячеек мапы с 2D-графиком в таблице и
 * на графике.
 */
export const TWO_DIMENSIONAL_FORMULA = {
  caseId: CASE_ID,
  title: 'Формула меняет значения в таблице и на графике мапы с 2D-графиком',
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
  copyName: createRunName('AA-900717 draft'),
  /**
   * Ячейки шага 3 (в "AAT-REAL pub 5": 11, 37, 74). Ячейка 0 со значением 0 при умножении не
   * меняется, поэтому берутся ячейки 1–3.
   */
  cells: [1, 2, 3],
  /**
   * Формула шага 3 в поле "Adjust" (операторы + - * /): умножение на 1.2. Значения остаются по
   * возрастанию (74·1.2 = 88.8 меньше значения ячейки 4 — 110.55).
   */
  formula: '*1.2',
  factor: 1.2,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    formulaApplied:
      '3.1 Формула применена; значения изменились в таблице и на графике в соответствии с формулой.',
  },
};
