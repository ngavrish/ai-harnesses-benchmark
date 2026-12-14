import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900738-001';

/**
 * Данные кейса AA-900738-001: максимизация 3D-графика мапы "Torque to Fuel Qty (EOM0)" в ECU Editor
 * чернового профиля скрывает "Info" и "Notes", сворачивает секцию с мапами и оставляет вместо таблицы
 * только строку "Adjust".
 */
export const THREE_DIMENSIONAL_GRAPH_MAXIMIZE = {
  caseId: CASE_ID,
  title:
    'Максимизация графика скрывает "Info" и "Notes" и оставляет вместо таблицы строку "Adjust"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный: редактор открывает
   * его только для чтения, и вместо строки "Adjust" показана строка "READ-ONLY MODE". Поэтому черновик
   * делается из "AAT-REAL pub 5" (тот же Cal ID F_SUPERDUTY_1112_67LCA, ECM+TCM), как в AA-900723-001.
   */
  copyName: createRunName('AA-900738 draft'),
  /** 3D-мапа кейса (ECM MAPS → Injection Quantity → Main Injection). */
  map: { name: 'Torque to Fuel Qty (EOM0)' },
  /** Локаторы ECU Editor (проверены вручную). */
  selectors: {
    /** Кнопка максимизации / возврата исходного размера 3D-графика. */
    resizeButton: '[id="3dplot-container"] .map-panel-resize-icon',
    /** Контейнер редактора; в режиме максимизации получает класс full-screen-mode. */
    editorContainer: '#ecu-editor-container',
    infoSection: '.map-body-info-container .info-panel',
    notesSection: '.map-body-info-container .notes-panel',
    /** Левая секция с мапами и её дерево. */
    mapsSection: '.menu-container',
    mapsTree: '.menu-container .menu-panel',
    /** Таблица значений мапы (тело панели таблицы) и её ячейки. */
    tableBody: '.map-sheet-container #sheet-cell-container',
    tableCells: '.map-sheet-container [id^="sheet-map-cell-"]',
    /** Строка "Adjust" — заголовок панели таблицы с полем правки значений. */
    adjustRow: '.map-sheet-container .sheet-panel-header',
    adjustField: '.sheet-panel-adjust-menu input',
  },
  fullScreenClass: /\bfull-screen-mode\b/,
  collapsedClass: /\bclosed\b/,
  /** Одна попытка нажатия кнопки размера графика внутри повторов до editorTimeoutMs. */
  resizeAttemptTimeoutMs: 30000,
  editorTimeoutMs: 120000,
  /**
   * Время теста с подготовкой и уборкой: черновик создаётся в редакторе источника, затем открывается
   * со своей строки DRAFT; строки ищутся прокруткой с догрузкой порций.
   */
  testTimeoutMs: 900000,
  /** Подсказка поля строки "Adjust", пока ячейки не выбраны. */
  adjustPlaceholder: 'Select cells to adjust values',
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    maximized:
      '2.1 Секции "Info" и "Notes" исчезают, секция с мапами сворачивается, вместо таблицы отображается только строка "Adjust".',
  },
};
