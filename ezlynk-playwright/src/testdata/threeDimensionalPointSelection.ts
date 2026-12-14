import { createRunName } from './runData.js';

const CASE_ID = 'AA-900723-001';

/**
 * Данные кейса AA-900723-001: точки мапы с 3D-графиком "Torque to Fuel Qty (EOM0)" выбираются на графике
 * и в таблице, с клавишей Ctrl доступен выбор нескольких точек.
 */
export const THREE_DIMENSIONAL_POINT_SELECTION = {
  caseId: CASE_ID,
  title: 'Точки выбираются на 3D-графике и в таблице, доступен мультиселект',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный: в режиме только
   * для чтения 3D-график не принимает нажатия, а ось X мапы испорчена прежними прогонами. Поэтому черновик
   * делается из "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM, конфигурации по умолчанию).
   */
  copyName: createRunName('AA-900723 draft'),
  /** 3D-мапа кейса (ECM MAPS → Injection Quantity → Main Injection): 16×16 точек. */
  map: {
    name: 'Torque to Fuel Qty (EOM0)',
    path: ['Injection Quantity', 'Main Injection', 'Torque to Fuel Qty (EOM0)'],
    pointsCount: 256,
  },
  /** Id canvas 3D-графика (начинается с цифры, поэтому селектор по атрибуту). */
  plotCanvasId: '3dplot-canvas',
  /** Точка шага 3: x — столбец оси X, y — строка оси Y (ячейка sheet-map-cell-<y>-<x>). */
  firstPoint: { x: 5, y: 8 },
  /** Точки шага 4, выбираемые с клавишей Ctrl. */
  extraPoints: [
    { x: 9, y: 4 },
    { x: 12, y: 11 },
  ],
  multiSelectKey: 'Control' as const,
  /** Прозрачность пикселей точек в буфере распознавания нажатий графика (у области между точками — иная). */
  pickPointAlpha: 254,
  /**
   * Выбранная точка рисуется красным (VERTICES_SELECT_COLOR = [1, 0, 0]). Вручную у каждой выбранной точки
   * 9–14 красных пикселей в радиусе 6 px, вне выбранных точек — 0; до выбора красного на графике нет.
   */
  selectedColor: { minRed: 200, maxGreen: 60, maxBlue: 60 },
  markRadiusPx: 8,
  minRedPixelsPerPoint: 3,
  /** Время, за которое график распознаёт нажатие и перерисовывает выбор. */
  selectTimeoutMs: 15000,
  /** Время, за которое выбор на графике отображается в таблице (в занятом загрузкой редакторе — дольше). */
  tableSyncTimeoutMs: 30000,
  plotTimeoutMs: 60000,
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
