import { createRunName } from './runData.js';

const CASE_ID = 'AA-900715-001';

/**
 * Данные кейса AA-900715-001: значение одной ячейки мапы с 2D-графиком меняется в таблице и на графике.
 */
export const TWO_DIMENSIONAL_CELL_VALUE_CHANGE = {
  caseId: CASE_ID,
  title: 'Значение одной ячейки меняется в таблице и на графике мапы с 2D-графиком',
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
  copyName: createRunName('AA-900715 draft'),
  /** Номер ячейки (с 0) шага 3: исходное значение 147 в "AAT-REAL pub 5". */
  cell: 5,
  /** Новое значение ячейки шага 3 (в пределах шкалы мапы 0..1500, отличается от исходного). */
  newValue: '160',
  /** Ввод в поле "Adjust": "=" задаёт значение выделенных ячеек. */
  adjustPrefix: '=',
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    valueChanged: '3.1 Значение изменилось в таблице и на графике.',
  },
};
