import { createRunName } from './runData.js';

const CASE_ID = 'AA-900713-001';

/**
 * Данные кейса AA-900713-001: точки мапы с 2D-графиком выбираются на графике и в таблице,
 * с клавишей Ctrl доступен выбор нескольких точек.
 */
export const TWO_DIMENSIONAL_CHART_SELECTION = {
  caseId: CASE_ID,
  title:
    'Точки выбираются на графике и в таблице мапы с 2D-графиком, доступен выбор нескольких точек',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный, и ось
   * "Torque axis Tq to Fuel Qty (EOM0)" в нём испорчена (0, 12, 100, 100, 100, …: точки графика
   * накладываются), поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID, ECM+TCM,
   * конфигурации по умолчанию, та же мапа без повторяющихся значений).
   */
  copyName: createRunName('AA-900713 draft'),
  /** Мапа с 2D-графиком из Test Data кейса: путь в дереве "ECM MAPS". */
  map: {
    name: 'Torque axis Tq to Fuel Qty (EOM0)',
    catalogId: 246898,
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
    pointsCount: 16,
  },
  /** Номер точки (с 0) шага 3. */
  firstPoint: 5,
  /** Номера точек (с 0) шага 4, выбираемых с клавишей Ctrl. */
  extraPoints: [9, 12],
  multiSelectKey: 'Control' as const,
  /** Одна попытка клика по узлу дерева внутри повторов. */
  treeClickTimeoutMs: 30000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singlePoint: '3.1 Точка выбрана на графике и в таблице.',
    multiSelect: '4.1 Выбор нескольких точек доступен; точки выбраны на графике и в таблице.',
  },
};
