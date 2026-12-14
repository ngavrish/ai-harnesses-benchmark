import { createRunName } from './runData.js';

const CASE_ID = 'AA-900714-001';

/**
 * Данные кейса AA-900714-001: ячейки мапы с 2D-графиком выбираются в таблице и на графике,
 * доступен выбор нескольких соседних ячеек.
 */
export const TWO_DIMENSIONAL_TABLE_SELECTION = {
  caseId: CASE_ID,
  title: 'Ячейки выбираются в таблице и на графике мапы с 2D-графиком, доступен мультиселект',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (открывается
   * только для чтения, ячейки не выбираются), и ось "Torque axis Tq to Fuel Qty (EOM0)" в нём испорчена,
   * поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID, ECM+TCM, та же мапа).
   */
  copyName: createRunName('AA-900714 draft'),
  /** Номер ячейки (с 0) шага 3. */
  singleCell: 5,
  /** Номера трёх соседних ячеек (с 0) шага 4, выбираемых протяжкой мыши. */
  adjacentCells: [7, 8, 9],
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singleCell: '3.1 Ячейка выбрана в таблице и на графике.',
    multiSelect: '4.1 Выбор нескольких ячеек доступен; ячейки выбраны в таблице и на графике.',
  },
};
