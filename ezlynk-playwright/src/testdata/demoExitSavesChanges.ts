const CASE_ID = 'AA-900757-001';

/**
 * Данные кейса AA-900757-001: кнопка "Exit" закрывает ECU Editor demo-профиля, а изменённое значение
 * ячейки мапы сохраняется и видно при повторном открытии прямой ссылки.
 */
export const DEMO_EXIT_SAVES_CHANGES = {
  caseId: CASE_ID,
  title: '"Exit" закрывает ECU Editor demo-профиля и сохраняет сделанные изменения',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Мапа кейса: путь в дереве "ECM MAPS". */
  map: {
    root: 'ECM MAPS',
    name: 'Torque axis Tq to Fuel Qty (EOM0)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
  },
  /** Ячейка первой строки первого столбца таблицы мапы. */
  cellSelector: '#sheet-map-cell-0-0',
  /** Поле "Adjust" активной панели таблицы: "=<значение>" задаёт значение выделенных ячеек. */
  adjustInput: '.sheet-panel-header-active #adjustInput',
  adjustPrefix: '=',
  /** На сколько меняется исходное значение ячейки (шаг 1). */
  delta: 1,
  /** Сохранение значения мапы: POST /api/ECUMapDataValue/<id профиля>/<id мапы>. */
  saveApiPrefix: '/api/ECUMapDataValue/',
  /** Контейнер ECU Editor: после "Exit" его на странице нет. */
  editorContainer: '.ecu-editor-container',
  exitButton: '.ecu-editor-exit-menu__button',
  /** Одна попытка клика по узлу дерева внутри повторов. */
  treeClickTimeoutMs: 30000,
  /** Загрузка редактора, сохранение мапы и выход. */
  editorTimeoutMs: 120000,
  /** Вход, визард, создание demo-профиля, два открытия редактора и уборка. */
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    editorClosed: '2.1 ECU Editor закрывается.',
    valueSaved:
      '3.1 Изменённое значение сохранилось: в ячейке первой строки первого столбца мапы "Torque axis Tq to Fuel Qty (EOM0)" — записанное исходное значение плюс 1.',
  },
};
