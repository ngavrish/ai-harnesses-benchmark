import { createRunName } from './runData.js';

const CASE_ID = 'AA-900716-001';

/**
 * Данные кейса AA-900716-001: значения нескольких ячеек мапы с 2D-графиком меняются в таблице и на
 * графике.
 */
export const TWO_DIMENSIONAL_CELLS_VALUE_CHANGE = {
  caseId: CASE_ID,
  title: 'Значения нескольких ячеек меняются в таблице и на графике мапы с 2D-графиком',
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
  copyName: createRunName('AA-900716 draft'),
  /** Три первые ячейки таблицы шага 3 (в "AAT-REAL pub 5": 0, 11, 37). */
  cells: [0, 1, 2],
  /**
   * Изменение значений шага 4: "+10" в поле "Adjust" прибавляет 10 к каждой выделенной ячейке —
   * каждая получает своё новое значение, порядок значений оси сохраняется (шкала мапы 0..1500).
   */
  adjustInput: '+10',
  delta: 10,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    valuesChanged: '4.1 Значения изменились в таблице и на графике.',
  },
};
