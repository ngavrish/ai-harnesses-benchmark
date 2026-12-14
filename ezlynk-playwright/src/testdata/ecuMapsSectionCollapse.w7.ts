import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900743-001';

/**
 * Данные кейса AA-900743-001: в ECU Editor чернового профиля секция с мапами сворачивается — остальные
 * секции занимают освободившееся место, затем разворачивается.
 */
export const ECU_MAPS_SECTION_COLLAPSE = {
  caseId: CASE_ID,
  title:
    'Секция с мапами сворачивается и разворачивается, остальные секции занимают освободившееся место',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. "AAT-REAL ECMTCM 1" на стенде публичный (только чтение) и с
   * повреждёнными данными, поэтому черновик делается из "AAT-REAL pub 5" (тот же Cal ID
   * F_SUPERDUTY_1112_67LCA, ECM+TCM).
   */
  copyName: createRunName('AA-900743 draft'),
  /** Локаторы секции с мапами и области мапы (проверены вручную). */
  selectors: {
    /** Левая секция с поиском и деревом мап; в свёрнутом виде у неё класс "closed". */
    mapsSection: '#ecu-editor-container > .menu-container',
    /** Заголовки дерева мап (ECM MAPS, TCM MAPS). */
    mapsTreeHeaders: '#ecu-editor-container > .menu-container .nav-menu-header',
    /** Кнопка-стрелка внизу развёрнутой секции: свернуть. */
    collapseButton: '#ecu-editor-container > .menu-container .menu-hide-button',
    /** Полоса свёрнутой секции: развернуть. */
    expandButton: '#ecu-editor-container > .menu-container .menu-back-button',
    /** Область мапы справа от секции (таблица, "Info", "Notes"). */
    mapArea: '#ecu-editor-container > .map-container',
    infoSection: '.map-body-info-container .info-panel',
    notesSection: '.map-body-info-container .notes-panel',
  },
  /** Класс свёрнутой секции с мапами. */
  collapsedClass: /\bclosed\b/,
  /** Допуск сравнения координат и ширин, px. */
  layoutTolerancePx: 1,
  /** Интервал опроса при ожидании конца перестройки раскладки, мс. */
  layoutPollIntervalMs: 300,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    collapsed: '1.1 Секция свёрнута, остальные секции заняли освободившееся пространство.',
    expanded: '2.1 Секция развёрнута.',
  },
};
