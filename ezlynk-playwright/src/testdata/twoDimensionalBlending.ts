import { createRunName } from './runData.js';

const CASE_ID = 'AA-900718-001';

/**
 * Данные кейса AA-900718-001: все типы "Blending" на мапе с 2D-графиком применяются по кнопке
 * или по Enter.
 */
export const TWO_DIMENSIONAL_BLENDING = {
  caseId: CASE_ID,
  title: 'Все типы blending на мапе с 2D-графиком применяются по кнопке или по Enter',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Черновой профиль кейса с меткой прогона. Источник — "AAT-REAL pub 5" (базовая подготовка
   * AA-900673): "AAT-REAL ECMTCM 1" на стенде публичный, с испорченной осью этой мапы.
   */
  profileName: createRunName('AA-900718 draft'),
  /** Мапа с 2D-графиком из Test Data кейса: путь в дереве "ECM MAPS". */
  map: {
    name: 'Torque axis Tq to Fuel Qty (EOM0)',
    path: ['Axis', 'Torque axis Tq to Fuel Qty (EOM0)'],
  },
  /** Ячейки 1–5 (индексы столбцов с 0 в единственной строке таблицы). */
  cells: [0, 1, 2, 3, 4],
  /** Ячейка 1 шагов 4 и 5. */
  singleCell: 0,
  /** Соседние ячейки 2–5, которые меняет смешивание. */
  neighbourCells: [1, 2, 3, 4],
  blendingTypes: ['None', 'Linear', 'Quadratic'],
  /** Тип без смешивания: соседние ячейки не меняются. */
  noBlendingType: 'None',
  /** Значение ячейки 1, вводимое в "Adjust" перед Enter для каждого типа. */
  enterValues: { None: '20', Linear: '40', Quadratic: '60' } as Record<string, string>,
  adjustPrefix: '=',
  activeClass: /\bblending-menu-active\b/,
  hiddenClass: /\bng-hide\b/,
  selectedClass: /\bsheet-map-cell-selected\b/,
  api: { mapValue: '/api/ECUMapDataValue/' },
  /** Одна попытка протяжки внутри повторов до editorTimeoutMs. */
  selectionTimeoutMs: 5000,
  editorTimeoutMs: 120000,
  testTimeoutMs: 900000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    multiSelect:
      '3.1 Выделено 5 ячеек; блок "Blending" при выделении нескольких ячеек не отображается (видны "Adjust" и "Smoothing").',
    button: '4.1 Blending всех типов применён.',
    enter: '5.1 Blending всех типов применён.',
  },
};
