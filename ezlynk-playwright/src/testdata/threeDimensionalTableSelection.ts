import { createRunName } from './runData.js';

const CASE_ID = 'AA-900724-001';

/**
 * Данные кейса AA-900724-001: ячейки мапы с 3D-графиком "Torque to Fuel Qty (EOM0)" выбираются в таблице
 * и выделяются в таблице и на графике, доступен выбор нескольких ячеек.
 */
export const THREE_DIMENSIONAL_TABLE_SELECTION = {
  caseId: CASE_ID,
  title: 'Ячейки выбираются в таблице и на 3D-графике, доступен мультиселект',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только для чтения:
   * ячейки не выбираются), а ось X этой мапы испорчена прежними прогонами. Поэтому черновик делается
   * из "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, конфигурации по умолчанию).
   */
  copyName: createRunName('AA-900724 draft'),
  /** Ячейка шага 3: x — столбец оси X, y — строка оси Y (ячейка sheet-map-cell-<y>-<x>). */
  singleCell: { x: 5, y: 8 },
  /** Строка шага 4 (ось Y, RPM): индекс строки и подпись заголовка. */
  rpmRow: { index: 1, label: '600' },
  /** Столбцы шага 4 (ось X) от 11 до 74: индексы и подписи заголовков. */
  torqueColumns: [
    { index: 1, label: '11' },
    { index: 2, label: '37' },
    { index: 3, label: '74' },
  ],
  /**
   * Точки строки 600 на графике стоят в ≈8 px друг от друга, поэтому красный пиксель относится к ближайшей
   * выбранной точке в пределах радиуса. Вручную: у каждой точки 22–29 красных пикселей в радиусе 5–8 px,
   * вне точек — 0.
   */
  nearestMarkRadiusPx: 8,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    singleCell: '3.1 Ячейка выбрана в таблице и на графике.',
    multiSelect: '4.1 Выбор нескольких ячеек доступен; ячейки выбраны в таблице и на графике.',
  },
};
